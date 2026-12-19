import { db, ordersTable, productsTable, couponsTable, replacementsTable, stockMovementsTable } from "@workspace/db";
import { and, desc, eq } from "drizzle-orm";
import { syncStock } from "./orders";
import { sendMessage } from "./whatsapp";
import * as M from "./messages";

type Order = typeof ordersTable.$inferSelect;
type Prod = typeof productsTable.$inferSelect;
const DAY = 86400000;
const MAX_REPLACEMENTS = 5;

// Warranty exists only when Auto replacement is ON and both the warranty days and the replacement interval are above 0.
// Otherwise no replacement is ever sent. Nothing is guessed from the product name.
export function warrantyDaysFor(p: { warrantyDays: number | null; claimWindowDays: number | null; autoReplacement?: boolean }): number {
  if (!p.autoReplacement) return 0;
  if (!p.warrantyDays || p.warrantyDays <= 0) return 0;
  if (!p.claimWindowDays || p.claimWindowDays <= 0) return 0;
  return p.warrantyDays;
}

const fmtDate = (d: Date) => new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", year: "numeric" }).format(d);
const sameNumber = (a: string, b: string) => a.replace(/\D/g, "").slice(-10) === b.replace(/\D/g, "").slice(-10);

async function check(o: Order, p: Prod) {
  const days = warrantyDaysFor(p);
  if (days <= 0) return { ok: false as const, reason: p.name + " does not come with a warranty." };
  if (!o.paidAt) return { ok: false as const, reason: "This order is not paid yet." };
  const end = new Date(o.paidAt.getTime() + days * DAY);
  if (Date.now() > end.getTime()) return { ok: false as const, reason: "The warranty for " + p.name + " ended on " + fmtDate(end) + "." };
  const done = await db.select().from(replacementsTable).where(and(eq(replacementsTable.orderId, o.id), eq(replacementsTable.productId, p.id)));
  if (done.some((r) => r.status === "pending")) return { ok: false as const, reason: "Your replacement for " + p.name + " is already approved and waiting for stock. We will send it soon." };
  const delivered = done.filter((r) => r.status === "delivered");
  if (delivered.length >= MAX_REPLACEMENTS) return { ok: false as const, reason: "This order has reached the maximum number of replacements." };
  const last = delivered.reduce((t, r) => Math.max(t, r.createdAt.getTime()), o.paidAt.getTime());
  const limit = last + p.claimWindowDays * DAY;
  if (Date.now() > limit) return { ok: false as const, reason: "The replacement claim period (" + p.claimWindowDays + " days after delivery) for " + p.name + " ended on " + fmtDate(new Date(limit)) + "." };
  return { ok: true as const, end };
}

// Looks up the order the customer typed and says which of its products can be replaced right now.
export async function findClaimable(owner: string, phone: string, orderNumber: string): Promise<{ error: string } | { error?: undefined; order: Order; options: Prod[] }> {
  const [o] = await db.select().from(ordersTable).where(and(eq(ordersTable.orderNumber, orderNumber.toUpperCase()), eq(ordersTable.ownerId, owner)));
  if (!o || !(sameNumber(o.customerPhone, phone) || (o.replacementPhone && sameNumber(o.replacementPhone, phone)))) return { error: "❌ I could not find that Order ID on this number. Please check it and send it again, or reply *cancel*." };
  const prods = await db.select().from(productsTable).where(eq(productsTable.ownerId, owner));
  const opts: { product: Prod; ok: boolean; reason: string }[] = [];
  for (const it of o.items) {
    const p = prods.find((x) => x.id === it.productId);
    if (!p || opts.some((x) => x.product.id === p.id)) continue;
    const r = await check(o, p);
    opts.push({ product: p, ok: r.ok, reason: r.ok ? "" : r.reason });
  }
  const ok = opts.filter((x) => x.ok);
  if (!ok.length) return { error: "⚠️ *No replacement possible*\n" + M.LINE + "\n" + (opts[0]?.reason ?? "This order has no products.") };
  return { order: o, options: ok.map((x) => x.product) };
}

// Delivers a replacement coupon (or records it as waiting for stock) and messages the customer.
export async function issueReplacement(o: Order, p: Prod, note: string | null, pendingId?: number, noPending = false) {
  const got = await db.transaction(async (tx) => {
    const [c] = await tx.select().from(couponsTable).where(and(eq(couponsTable.productId, p.id), eq(couponsTable.status, "available"))).orderBy(couponsTable.id).limit(1).for("update");
    if (!c) return null;
    await tx.update(couponsTable).set({ status: "sold", orderId: o.id, soldAt: new Date() }).where(eq(couponsTable.id, c.id));
    await tx.insert(stockMovementsTable).values({ ownerId: o.ownerId, productId: p.id, productName: p.name, change: -1, reason: "Replacement for " + o.orderNumber });
    await syncStock(tx, p.id);
    const vals = { status: "delivered", newCouponId: c.id, createdAt: new Date() };
    if (pendingId) await tx.update(replacementsTable).set(vals).where(eq(replacementsTable.id, pendingId));
    else await tx.insert(replacementsTable).values({ ownerId: o.ownerId, orderId: o.id, orderNumber: o.orderNumber, productId: p.id, productName: p.name, customerPhone: o.customerPhone, customerName: o.customerName, note, ...vals });
    return c;
  });
  if (!got) {
    if (!pendingId && !noPending) await db.insert(replacementsTable).values({ ownerId: o.ownerId, orderId: o.id, orderNumber: o.orderNumber, productId: p.id, productName: p.name, customerPhone: o.customerPhone, customerName: o.customerName, status: "pending", note });
    return { text: M.replacementPending(o.orderNumber, p.name), delivered: false };
  }
  const end = new Date(o.paidAt!.getTime() + warrantyDaysFor(p) * DAY);
  return { text: M.replacementDelivered(o.orderNumber, p.name, got.code, fmtDate(end), p.claimWindowDays), delivered: true };
}

export async function claimNow(o: Order, p: Prod, note: string) {
  const r = await check(o, p);
  if (!r.ok) return "⚠️ *No replacement possible*\n" + M.LINE + "\n" + r.reason;
  return (await issueReplacement(o, p, note)).text;
}

// Admin: deliver a replacement that was waiting for stock.
export async function deliverPending(owner: string, id: number) {
  const [r] = await db.select().from(replacementsTable).where(and(eq(replacementsTable.id, id), eq(replacementsTable.ownerId, owner)));
  if (!r || r.status !== "pending") throw new Error("This replacement is not waiting.");
  const [o] = await db.select().from(ordersTable).where(eq(ordersTable.id, r.orderId));
  const [p] = await db.select().from(productsTable).where(eq(productsTable.id, r.productId));
  if (!o || !p) throw new Error("Order or product no longer exists.");
  const out = await issueReplacement(o, p, r.note, id);
  if (!out.delivered) throw new Error("No stock available for " + p.name + ". Add codes first.");
  await sendMessage(o.replacementPhone || o.customerPhone, out.text, { accountId: o.accountId, ownerId: o.ownerId });
}

// Automatic: waiting replacements are sent as soon as stock exists, for as long as the warranty is valid.
export async function autoDeliverPending() {
  const rows = await db.select().from(replacementsTable).where(eq(replacementsTable.status, "pending"));
  for (const r of rows) {
    const [o] = await db.select().from(ordersTable).where(eq(ordersTable.id, r.orderId));
    const [p] = await db.select().from(productsTable).where(eq(productsTable.id, r.productId));
    if (!o || !p || !o.paidAt) continue;
    if (Date.now() > o.paidAt.getTime() + warrantyDaysFor(p) * DAY) { await rejectPending(r.id); continue; }
    const out = await issueReplacement(o, p, r.note, r.id);
    if (out.delivered) await sendMessage(o.replacementPhone || o.customerPhone, out.text, { accountId: o.accountId, ownerId: o.ownerId });
  }
}

// Automatic: after every claim period, each buyer (past or present) still under warranty gets a fresh coupon, until the warranty ends.
export async function autoRefreshCoupons(limit = 5) {
  const orders = await db.select().from(ordersTable).where(eq(ordersTable.paymentStatus, "paid"));
  const prods = await db.select().from(productsTable);
  const reps = await db.select().from(replacementsTable);
  let sent = 0;
  for (const o of orders) {
    if (sent >= limit) break;
    if (!o.paidAt || o.status === "cancelled") continue;
    for (const it of o.items) {
      const p = prods.find((x) => x.id === it.productId);
      if (!p) continue;
      const days = warrantyDaysFor(p);
      if (days <= 0 || Date.now() > o.paidAt.getTime() + days * DAY) continue;
      const mine = reps.filter((r) => r.orderId === o.id && r.productId === p.id);
      if (mine.some((r) => r.status === "pending")) continue;
      const last = mine.filter((r) => r.status === "delivered").reduce((t, r) => Math.max(t, r.createdAt.getTime()), o.paidAt.getTime());
      if (Date.now() < last + p.claimWindowDays * DAY) continue;
      const out = await issueReplacement(o, p, "Automatic refresh", undefined, true);
      if (!out.delivered) continue;
      await sendMessage(o.replacementPhone || o.customerPhone, out.text, { accountId: o.accountId, ownerId: o.ownerId });
      sent++;
      await new Promise((r) => setTimeout(r, 4000));
      break;
    }
  }
}

export async function rejectPending(id: number, owner?: string) {
  await db.update(replacementsTable).set({ status: "rejected" }).where(and(eq(replacementsTable.id, id), ...(owner ? [eq(replacementsTable.ownerId, owner)] : []), eq(replacementsTable.status, "pending")));
}

export const listReplacements = (owner: string) => db.select().from(replacementsTable).where(eq(replacementsTable.ownerId, owner)).orderBy(desc(replacementsTable.id)).limit(300);
