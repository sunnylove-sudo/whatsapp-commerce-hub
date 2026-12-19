import { db, ordersTable, productsTable, customersTable, stockMovementsTable, couponsTable, type OrderItemRow } from "@workspace/db";
import { and, eq, gte, inArray, sql } from "drizzle-orm";
import { sendMessage } from "./whatsapp";
import { couponDelivery, paymentRejected, paymentExpired } from "./messages";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
export class StockError extends Error {}

export async function syncStock(tx: Tx | typeof db, productId: number) {
  const [r] = await tx.select({ n: sql<number>`count(*)::int` }).from(couponsTable)
    .where(and(eq(couponsTable.productId, productId), eq(couponsTable.status, "available")));
  await tx.update(productsTable).set({ stock: r.n }).where(eq(productsTable.id, productId));
}

export async function serializeOrders(rows: (typeof ordersTable.$inferSelect)[]) {
  const ids = rows.map((r) => r.id);
  const cs = ids.length
    ? await db.select({ orderId: couponsTable.orderId, code: couponsTable.code, productName: productsTable.name })
        .from(couponsTable).innerJoin(productsTable, eq(productsTable.id, couponsTable.productId))
        .where(inArray(couponsTable.orderId, ids))
    : [];
  return rows.map((o) => ({
    ...o, total: Number(o.total), createdAt: o.createdAt.toISOString(), paidAt: o.paidAt?.toISOString() ?? null,
    coupons: cs.filter((c) => c.orderId === o.id).map((c) => ({ productName: c.productName, code: c.code })),
  }));
}

export async function placeOrder(owner: string, phone: string, name: string | null, cart: { productId: number; quantity: number }[], role: "customer" | "reseller" = "customer", accountId?: number) {
  return db.transaction(async (tx) => {
    const items: OrderItemRow[] = [];
    const picked: { productId: number; ids: number[] }[] = [];
    for (const line of cart) {
      const [p] = await tx.select().from(productsTable).where(and(eq(productsTable.id, line.productId), eq(productsTable.ownerId, owner))).for("update");
      if (!p || !p.active) throw new StockError("A product in your cart is no longer available.");
      const avail = await tx.select({ id: couponsTable.id }).from(couponsTable)
        .where(and(eq(couponsTable.productId, p.id), eq(couponsTable.status, "available")))
        .orderBy(couponsTable.id).limit(line.quantity).for("update");
      if (avail.length < line.quantity) throw new StockError(p.name + " has only " + avail.length + " left.");
      picked.push({ productId: p.id, ids: avail.map((a) => a.id) });
      items.push({ productId: p.id, name: p.name, quantity: line.quantity, unitPrice: Number(role === "reseller" && p.resellerPrice !== null ? p.resellerPrice : p.price) });
    }
    const base = items.reduce((s, i) => s + i.unitPrice * i.quantity, 0);
    // Add a few paise so every open order has a unique amount; the payment email is matched on this amount.
    const open = await tx.select({ total: ordersTable.total }).from(ordersTable)
      .where(and(eq(ordersTable.ownerId, owner), eq(ordersTable.status, "pending"), inArray(ordersTable.paymentStatus, ["unpaid", "submitted"]), gte(ordersTable.createdAt, new Date(Date.now() - 2 * 86400000))));
    const taken = new Set(open.map((o) => Math.round(Number(o.total) * 100)));
    const baseP = Math.round(base * 100);
    const offsets = [...Array.from({ length: 9 }, (_, i) => (i + 1) * 10), ...Array.from({ length: 99 }, (_, i) => i + 1)];
    const off = offsets.find((k) => !taken.has(baseP + k));
    if (off === undefined) throw new StockError("Too many orders are waiting for payment right now. Please try again in a few minutes.");
    const total = (baseP + off) / 100;
    let [c] = await tx.select().from(customersTable).where(and(eq(customersTable.phone, phone), eq(customersTable.ownerId, owner)));
    if (!c) [c] = await tx.insert(customersTable).values({ ownerId: owner, phone, name }).returning();
    const orderNumber = "ORD-" + Date.now().toString(36).toUpperCase() + Math.floor(Math.random() * 90 + 10);
    const [o] = await tx.insert(ordersTable).values({
      ownerId: owner, orderNumber, customerId: c.id, customerName: c.name ?? name, customerPhone: phone, accountId: accountId ?? null, total: total.toFixed(2), items,
    }).returning();
    for (const pk of picked) {
      await tx.update(couponsTable).set({ status: "reserved", orderId: o.id }).where(inArray(couponsTable.id, pk.ids));
      const it = items.find((i) => i.productId === pk.productId)!;
      await tx.insert(stockMovementsTable).values({ ownerId: owner, productId: pk.productId, productName: it.name, change: -pk.ids.length, reason: "Reserved for " + orderNumber });
      await syncStock(tx, pk.productId);
    }
    return o;
  });
}

// Gives the order a unique USDT amount (rate-converted, with unique 3rd-4th decimals) so the Binance deposit can be matched.
export async function assignUsdtAmount(orderId: number, rate: number): Promise<number | null> {
  return db.transaction(async (tx) => {
    const [o] = await tx.select().from(ordersTable).where(eq(ordersTable.id, orderId)).for("update");
    if (!o || o.status !== "pending" || o.paymentStatus === "paid") return null;
    if (o.payMethod === "usdt" && o.usdtAmount) return Number(o.usdtAmount);
    const open = await tx.select({ a: ordersTable.usdtAmount }).from(ordersTable).where(and(eq(ordersTable.payMethod, "usdt"), eq(ordersTable.status, "pending"), inArray(ordersTable.paymentStatus, ["unpaid", "submitted"])));
    const taken = new Set(open.map((x) => Math.round(Number(x.a) * 10000)));
    const base = Math.ceil((Number(o.total) / rate) * 100) * 100; // in 1/10000 USDT, rounded up to 0.01
    let k = 1 + Math.floor(Math.random() * 99);
    for (let i = 0; i < 99 && taken.has(base + k); i++) k = (k % 99) + 1;
    if (taken.has(base + k)) return null;
    const amt = (base + k) / 10000;
    await tx.update(ordersTable).set({ payMethod: "usdt", usdtAmount: amt.toFixed(4) }).where(eq(ordersTable.id, orderId));
    return amt;
  });
}

export async function submitPaymentProof(orderId: number, note: string) {
  const [o] = await db.update(ordersTable).set({ paymentStatus: "submitted", paymentNote: note })
    .where(and(eq(ordersTable.id, orderId), inArray(ordersTable.paymentStatus, ["unpaid", "submitted"]), eq(ordersTable.status, "pending"))).returning();
  return o ?? null;
}

export async function releaseOrder(orderId: number, reason: string) {
  await db.transaction(async (tx) => {
    const held = await tx.select().from(couponsTable).where(and(eq(couponsTable.orderId, orderId), eq(couponsTable.status, "reserved")));
    if (!held.length) return;
    await tx.update(couponsTable).set({ status: "available", orderId: null }).where(inArray(couponsTable.id, held.map((h) => h.id)));
    const byProduct = new Map<number, number>();
    for (const h of held) byProduct.set(h.productId, (byProduct.get(h.productId) ?? 0) + 1);
    for (const [pid, n] of byProduct) {
      const [p] = await tx.select().from(productsTable).where(eq(productsTable.id, pid));
      await tx.insert(stockMovementsTable).values({ ownerId: p?.ownerId ?? "", productId: pid, productName: p?.name ?? "Product", change: n, reason });
      await syncStock(tx, pid);
    }
  });
}

export async function approvePayment(orderId: number) {
  const done = await db.transaction(async (tx) => {
    const [o] = await tx.select().from(ordersTable).where(eq(ordersTable.id, orderId)).for("update");
    if (!o) return { error: "Order not found" as const };
    if (o.paymentStatus === "paid") return { error: "Order is already paid" as const };
    if (o.status === "cancelled") return { error: "Order was cancelled" as const };
    const [u] = await tx.update(ordersTable).set({ paymentStatus: "paid", status: "delivered", paidAt: new Date() }).where(eq(ordersTable.id, orderId)).returning();
    await tx.update(couponsTable).set({ status: "sold", soldAt: new Date() }).where(eq(couponsTable.orderId, orderId));
    return { order: u };
  });
  if ("error" in done) return done;
  const [ser] = await serializeOrders([done.order]);
  const byName = new Map<string, string[]>();
  for (const c of ser.coupons) byName.set(c.productName, [...(byName.get(c.productName) ?? []), c.code]);
  await sendMessage(done.order.customerPhone, couponDelivery(done.order.orderNumber, [...byName]), { accountId: done.order.accountId, ownerId: done.order.ownerId });
  return { order: ser };
}

export async function rejectPayment(orderId: number) {
  const [o] = await db.select().from(ordersTable).where(eq(ordersTable.id, orderId));
  if (!o) return { error: "Order not found" as const };
  if (o.paymentStatus === "paid") return { error: "Order is already paid" as const };
  await releaseOrder(orderId, "Released: " + o.orderNumber + " rejected");
  const [u] = await db.update(ordersTable).set({ paymentStatus: "failed", status: "cancelled" }).where(eq(ordersTable.id, orderId)).returning();
  await sendMessage(u.customerPhone, paymentRejected(u.orderNumber), { accountId: u.accountId, ownerId: u.ownerId });
  const [ser] = await serializeOrders([u]);
  return { order: ser };
}

// Cancels orders that were never paid so their reserved coupon codes go back on sale.
export async function expireStaleOrders() {
  const now = Date.now();
  const stale = await db.select().from(ordersTable).where(and(eq(ordersTable.status, "pending"), inArray(ordersTable.paymentStatus, ["unpaid", "submitted"])));
  for (const o of stale) {
    const ageMin = (now - o.createdAt.getTime()) / 60000;
    if (ageMin < (o.paymentStatus === "unpaid" ? 10 : 30)) continue;
    const [u] = await db.update(ordersTable).set({ paymentStatus: "failed", status: "cancelled" })
      .where(and(eq(ordersTable.id, o.id), eq(ordersTable.status, "pending"), inArray(ordersTable.paymentStatus, ["unpaid", "submitted"]))).returning();
    if (!u) continue;
    await releaseOrder(u.id, "Released: " + u.orderNumber + " expired unpaid");
    await sendMessage(u.customerPhone, paymentExpired(u.orderNumber), { accountId: u.accountId, ownerId: u.ownerId });
  }
}
