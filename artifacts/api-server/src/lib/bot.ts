import { ownerSettings, getUser } from "./tenant";
import { db, productsTable, customersTable, ordersTable, botSessionsTable } from "@workspace/db";
import { and, desc, eq, gt, sql } from "drizzle-orm";
import { logger } from "./logger";
import { logMessage, sendMessage } from "./whatsapp";
import { createPaymentLink, isPaymentConfigured } from "./payment";
import QRCode from "qrcode";
import * as M from "./messages";
import { redeemGiveaway } from "./giveaways";
import { findClaimable, claimNow } from "./replacements";
import { placeOrder, StockError, submitPaymentProof, assignUsdtAmount, approvePayment, rejectPayment } from "./orders";

type Cart = { productId: number; quantity: number }[];
type Session = { state: string; data: { cart?: Cart; pending?: number; qty?: number; orderId?: number; claimOrder?: string; list?: number[]; name?: string } };
type Role = "customer" | "reseller";
type Prod = typeof productsTable.$inferSelect;
const priceFor = (p: Prod, role: Role) => Number(role === "reseller" && p.resellerPrice !== null ? p.resellerPrice : p.price);

const STALE_MS = 6 * 60 * 60 * 1000;

const settingsCache = new Map<string, { at: number; v: Awaited<ReturnType<typeof ownerSettings>> }>();
async function getSettings(owner: string) {
  const c = settingsCache.get(owner);
  if (c && Date.now() - c.at < 5000) return c.v;
  const v = await ownerSettings(owner);
  settingsCache.set(owner, { at: Date.now(), v });
  return v;
}

const money = M.money;
const menuText = M.menuText;

async function loadSession(owner: string, phone0: string): Promise<Session> {
  const phone = owner + "|" + phone0;
  const [s] = await db.select().from(botSessionsTable).where(eq(botSessionsTable.phone, phone));
  if (!s || Date.now() - s.updatedAt.getTime() > STALE_MS) return { state: "idle", data: {} };
  return { state: s.state, data: s.data as Session["data"] };
}
async function saveSession(owner: string, phone0: string, s: Session) {
  const phone = owner + "|" + phone0;
  await db.insert(botSessionsTable).values({ phone, state: s.state, data: s.data })
    .onConflictDoUpdate({ target: botSessionsTable.phone, set: { state: s.state, data: s.data, updatedAt: new Date() } });
}

async function cartSummary(cart: Cart, cur: string, role: Role) {
  const lines: string[] = [];
  let total = 0;
  for (const l of cart) {
    const [p] = await db.select().from(productsTable).where(eq(productsTable.id, l.productId));
    if (!p) continue;
    const sub = priceFor(p, role) * l.quantity;
    total += sub;
    lines.push("▫️ " + l.quantity + " × " + p.name + "  —  " + money(cur, sub));
  }
  return { text: lines.join("\n"), total };
}

async function productList(owner: string, cur: string, session: Session, role: Role) {
  const rows = await db.select().from(productsTable)
    .where(and(eq(productsTable.ownerId, owner), eq(productsTable.active, true), gt(productsTable.stock, 0))).orderBy(productsTable.name);
  session.data.list = rows.map((r) => r.id);
  return M.productListText(cur, rows.map((r) => ({ name: r.name, price: String(priceFor(r, role)) })));
}

const tokens = (t: string): string[] => (t.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []);
const STOP = new Set("price pricing prices rate rates cost kitna kitne kitni hai hain ka ki ke me mein buy want need the a an for of to please hi hello hey details detail info information how much kya aur mujhe muje do dedo bhai bro sir and is are available stock chahiye chaiye lena lene batao bata send plan plans subscription account".split(" "));
const YES = new Set("yes y yeah yep yup yess haan han haa ha hanji ji ok okay okk sure confirm confirmed buy order done thik theek sahi proceed pay payment kardo kar lelo le chalo हाँ हां हा जी ठीक ओके बिल्कुल कर दो".split(" "));
const NO = new Set("no nope nahi nahin nai na cancel mat stop नहीं नही ना".split(" "));
const isYes = (t: string) => { const w = tokens(t); return w.some((x) => YES.has(x)) && !w.some((x) => NO.has(x)); };
const isNo = (t: string) => tokens(t).some((x) => NO.has(x));

// Finds products whose name matches what the customer typed (best matches only).
async function matchProducts(owner: string, text: string) {
  const words = tokens(text).filter((w) => !STOP.has(w));
  if (!words.length) return { hits: [] as Prod[], qty: 1 };
  const rows = await db.select().from(productsTable).where(and(eq(productsTable.ownerId, owner), eq(productsTable.active, true)));
  const scored = rows.map((p) => {
    const nt = tokens(p.name);
    const score = words.filter((w) => w.length >= 3 && nt.some((n) => n === w || (w.length >= 4 && (n.startsWith(w) || w.startsWith(n) && n.length >= 4)))).length;
    return { p, score, nt };
  }).filter((x) => x.score > 0);
  const top = Math.max(0, ...scored.map((x) => x.score));
  const hits = scored.filter((x) => x.score === top).map((x) => x.p);
  const nameNums = new Set(hits.flatMap((p) => tokens(p.name)));
  const q = words.find((w) => /^\d+$/.test(w) && !nameNums.has(w) && Number(w) >= 1 && Number(w) <= 50);
  return { hits, qty: q ? Number(q) : 1 };
}

const REPLACE_RE = /replace|warranty|stopped working|stop working|not working|nahi chal|band ho|kaam nahi|working nahi/i;
const ORDER_RE = /\bORD-[A-Z0-9]+\b/i;

const digits = (v: string | null | undefined) => (v ?? "").replace(/\D/g, "");

export async function handleIncoming(phone: string, name: string | null, textRaw: string, opts: { simulated?: boolean; role?: Role; accountId?: number; ownerId: string }): Promise<void> {
  const owner = opts.ownerId;
  const u = await getUser(owner);
  if (!u || u.status === "suspended") return;
  const role: Role = opts.role ?? "customer";
  const text = textRaw.trim();
  const [, settings, sessionLoaded] = await Promise.all([logMessage(owner, phone, "in", textRaw), getSettings(owner), loadSession(owner, phone)]);
  const cur = settings.currency;
  const reply = (t: string) => sendMessage(phone, t, { simulated: opts.simulated, accountId: opts.accountId, ownerId: owner });

  let [cust] = await db.select().from(customersTable).where(and(eq(customersTable.phone, phone), eq(customersTable.ownerId, owner)));
  if (!cust) [cust] = await db.insert(customersTable).values({ ownerId: owner, phone, name, simulated: !!opts.simulated }).returning();
  else if (name && !cust.name) await db.update(customersTable).set({ name }).where(eq(customersTable.id, cust.id));
  if (opts.simulated && !cust.simulated) await db.update(customersTable).set({ simulated: true }).where(eq(customersTable.id, cust.id));
  const displayName = cust.name || name || phone;

  const s = sessionLoaded;
  const usdtOn = !!(settings.binanceId?.trim() && settings.bep20Address?.trim() && Number(settings.usdtRate) > 0);
  const sendUsdt = async (orderId: number) => {
    const amt = await assignUsdtAmount(orderId, Number(settings.usdtRate));
    const [o] = await db.select().from(ordersTable).where(eq(ordersTable.id, orderId));
    if (amt === null || !o) { await reply("ℹ️ This order is no longer waiting for payment."); return saveSession(owner, phone, { state: "idle", data: {} }); }
    await reply(M.usdtPayText(o.orderNumber, amt, settings.binanceId!.trim(), settings.bep20Address!.trim()));
    return saveSession(owner, phone, { state: "awaiting_payment", data: { orderId: o.id } });
  };
  const sendPayment = async (order: { id: number; orderNumber: string; total: string }) => {
    let auto: { link: string; ref: string } | null = null;
    if (isPaymentConfigured()) {
      try { auto = await createPaymentLink({ orderNumber: order.orderNumber, total: Number(order.total), customerPhone: phone }); } catch (err) { logger.error({ err, order: order.orderNumber }, "payment link failed, using manual payment"); }
    }
    if (auto) {
      await db.update(ordersTable).set({ paymentLink: auto.link, paymentRef: auto.ref }).where(eq(ordersTable.id, order.id));
      await reply(M.payLinkText(cur, order.orderNumber, Number(order.total), auto.link));
      return saveSession(owner, phone, { state: "awaiting_payment", data: { orderId: order.id } });
    }
    const upi = settings.upiId?.trim();
    let qrImage = settings.paymentQrImage;
    let ins = settings.paymentInstructions || null;
    if (upi) {
      // A fresh UPI QR with this order's exact amount, so the customer never has to type it.
      const uri = "upi://pay?pa=" + encodeURIComponent(upi) + "&pn=" + encodeURIComponent(settings.storeName) + "&am=" + Number(order.total).toFixed(2) + "&cu=INR&tn=" + encodeURIComponent(order.orderNumber);
      qrImage = await QRCode.toDataURL(uri, { width: 640, margin: 2 });
      ins = "UPI ID: " + upi + (ins ? "\n" + ins : "");
    }
    if (qrImage) {
      await sendMessage(phone, M.payQrText(cur, order.orderNumber, Number(order.total), ins), { image: qrImage, simulated: opts.simulated, accountId: opts.accountId, ownerId: owner });
    } else {
      await reply(M.payManualText(cur, order.orderNumber, Number(order.total), ins));
    }
    return saveSession(owner, phone, { state: "awaiting_payment", data: { orderId: order.id } });
  };

  const greetAndMenu = async () => {
    await reply(M.greeting(settings.greetingTemplate, displayName, settings.storeName) + "\n\n" + menuText(settings.storeName));
    await saveSession(owner, phone, { state: "menu", data: { cart: s.data.cart } });
  };

  const num = /^\d+$/.test(text) ? Number(text) : NaN;

  if (role === "customer" || role === "reseller") {
    const catalog = async () => {
      await Promise.all([reply(M.welcomeText(cust.name || name, settings.storeName)), saveSession(owner, phone, { state: "idle", data: {} })]);
      return;
    };
    const offer = async (p: Prod, qty: number) => {
      if (p.stock < 1) { await reply("😔 *" + p.name + "* is out of stock right now. Please check back soon."); return saveSession(owner, phone, { state: "idle", data: {} }); }
      const q = Math.min(qty, p.stock);
      await reply(M.productInfoConfirm(cur, p, priceFor(p, role), q));
      return saveSession(owner, phone, { state: "confirm_buy", data: { pending: p.id, qty: q } });
    };
    const words = tokens(text);

    const rm = text.match(/^\/?redeem\b\s*(.*)$/i);
    if (rm && (text.startsWith("/") || rm[1])) {
      await reply(await redeemGiveaway(owner, phone, cust.name || name, rm[1]));
      return saveSession(owner, phone, { state: "idle", data: {} });
    }

    // Warranty replacement: customer gives the Order ID, and a fresh coupon is delivered if still covered.
    const startClaim = async (orderNumber: string) => {
      const f = await findClaimable(owner, phone, orderNumber);
      if (f.error !== undefined) { await reply(f.error); return saveSession(owner, phone, { state: "replace_order", data: {} }); }
      if (f.options.length === 1) {
        await reply(await claimNow(f.order, f.options[0], text));
        return saveSession(owner, phone, { state: "idle", data: {} });
      }
      await reply(M.replacementPick(f.order.orderNumber, f.options.map((p, i) => "*" + (i + 1) + ".*  " + p.name)));
      return saveSession(owner, phone, { state: "replace_pick", data: { claimOrder: f.order.orderNumber, list: f.options.map((p) => p.id) } });
    };
    if (s.state === "replace_pick" && s.data.claimOrder && s.data.list && !Number.isNaN(num) && s.data.list[num - 1]) {
      const f = await findClaimable(owner, phone, s.data.claimOrder);
      const p = f.error === undefined ? f.options.find((x) => x.id === s.data.list![num - 1]) : undefined;
      if (f.error === undefined && p) { await reply(await claimNow(f.order, p, "Replacement request")); return saveSession(owner, phone, { state: "idle", data: {} }); }
      await reply("⚠️ This replacement is no longer possible.");
      return saveSession(owner, phone, { state: "idle", data: {} });
    }
    if (s.state === "replace_order") {
      if (/^\s*(cancel|stop|0)\s*$/i.test(text)) { await reply("👍 Okay, replacement request cancelled."); return saveSession(owner, phone, { state: "idle", data: {} }); }
      const om = text.match(ORDER_RE);
      if (om) return startClaim(om[0]);
      await reply(M.replacementAskOrder());
      return;
    }
    if (REPLACE_RE.test(text)) {
      const om = text.match(ORDER_RE);
      if (om) return startClaim(om[0]);
      await reply(M.replacementAskOrder());
      return saveSession(owner, phone, { state: "replace_order", data: {} });
    }

    if (s.state === "confirm_buy" && s.data.pending) {
      const [p] = await db.select().from(productsTable).where(eq(productsTable.id, s.data.pending));
      const m = await matchProducts(owner, text);
      if (p && isYes(text) && !(m.hits.length && !m.hits.some((h) => h.id === p.id))) {
        try {
          const order = await placeOrder(owner, phone, cust.name ?? name, [{ productId: p.id, quantity: s.data.qty ?? 1 }], role, opts.accountId);
          if (usdtOn) { await reply(M.payChoiceText(order.orderNumber, Number(order.total), cur)); return saveSession(owner, phone, { state: "choose_pay", data: { orderId: order.id } }); }
          return await sendPayment(order);
        } catch (e) {
          if (e instanceof StockError) { await reply(M.notAvailable(e.message)); return; }
          throw e;
        }
      }
      if (isNo(text) && !m.hits.length) { await reply("👍 No problem! Type any product name whenever you want to see its details."); return saveSession(owner, phone, { state: "idle", data: {} }); }
      // fall through: they may be asking about a different product
    }

    if (s.state === "choose_product" && s.data.list && !Number.isNaN(num) && s.data.list[num - 1]) {
      const [p] = await db.select().from(productsTable).where(eq(productsTable.id, s.data.list[num - 1]));
      if (p) return offer(p, s.data.qty ?? 1);
    }

    if (s.state === "choose_pay" && s.data.orderId) {
      const [o] = await db.select().from(ordersTable).where(eq(ordersTable.id, s.data.orderId));
      if (!o || o.paymentStatus === "paid" || o.status !== "pending") { await reply("ℹ️ This order is no longer waiting for payment. Type a product name to start a new order."); return saveSession(owner, phone, { state: "idle", data: {} }); }
      if (/^1$|upi|qr|gpay|phonepe|paytm/i.test(text)) return sendPayment(o);
      if (/^2$|usdt|crypto|binance|bep/i.test(text)) return sendUsdt(o.id);
      await reply(M.payChoiceText(o.orderNumber, Number(o.total), cur));
      return;
    }
    if (usdtOn && s.state === "awaiting_payment" && s.data.orderId && /usdt|crypto|binance|bep/i.test(text)) return sendUsdt(s.data.orderId);
    if (s.state === "confirm_usdt" && s.data.orderId) {
      if (isYes(text)) {
        const amt = await assignUsdtAmount(s.data.orderId, Number(settings.usdtRate));
        const [o] = await db.select().from(ordersTable).where(eq(ordersTable.id, s.data.orderId));
        if (amt === null || !o) { await reply("ℹ️ This order is no longer waiting for payment."); return saveSession(owner, phone, { state: "idle", data: {} }); }
        await reply(M.usdtPayText(o.orderNumber, amt, settings.binanceId!.trim(), settings.bep20Address!.trim()));
        return saveSession(owner, phone, { state: "awaiting_payment", data: { orderId: o.id } });
      }
      if (isNo(text)) { const [o] = await db.select().from(ordersTable).where(eq(ordersTable.id, s.data.orderId)); if (o) return sendPayment(o); }
    }

    if (s.state === "awaiting_payment" && s.data.orderId) {
      const m = await matchProducts(owner, text);
      if (!m.hits.length) {
        const o = await submitPaymentProof(s.data.orderId, text);
        if (!o) { await reply("ℹ️ This order is no longer waiting for payment. Type a product name to start a new order."); return saveSession(owner, phone, { state: "idle", data: {} }); }
        await reply(M.proofReceived(o.orderNumber));
        return saveSession(owner, phone, { state: "idle", data: {} });
      }
    }

    if (words.some((w) => w === "track" || w === "status")) {
      const [o] = await db.select().from(ordersTable).where(and(eq(ordersTable.customerPhone, phone), eq(ordersTable.ownerId, owner))).orderBy(desc(ordersTable.createdAt)).limit(1);
      await reply(M.trackText(cur, o));
      return;
    }
    if (words.includes("history") || (words.includes("my") && words.includes("orders"))) {
      const rows = await db.select().from(ordersTable).where(and(eq(ordersTable.customerPhone, phone), eq(ordersTable.ownerId, owner))).orderBy(desc(ordersTable.createdAt)).limit(5);
      await reply(M.historyText(cur, rows));
      return;
    }

    const m = await matchProducts(owner, text);
    if (m.hits.length === 1) return offer(m.hits[0], m.qty);
    if (m.hits.length > 1) {
      const shown = m.hits.slice(0, 8);
      await reply(["🔎 *I found a few matches:*", M.LINE, ...shown.map((p, i) => "*" + (i + 1) + ".*  " + p.name + "  —  " + money(cur, priceFor(p, role))), M.LINE, "👉 Reply with the *number* or the full name of the one you want."].join("\n"));
      return saveSession(owner, phone, { state: "choose_product", data: { list: shown.map((p) => p.id), qty: m.qty } });
    }
    return catalog();
  }

  if (s.state === "idle") return greetAndMenu();
  if (text === "0") {
    await reply(menuText(settings.storeName));
    return saveSession(owner, phone, { state: "menu", data: { cart: s.data.cart } });
  }


  if (s.state === "awaiting_payment" && s.data.orderId) {
    const o = await submitPaymentProof(s.data.orderId, text);
    if (!o) { await reply("ℹ️ This order is no longer waiting for payment.\n\n" + menuText(settings.storeName)); return saveSession(owner, phone, { state: "menu", data: {} }); }
    await reply(M.proofReceived(o.orderNumber));
    return saveSession(owner, phone, { state: "menu", data: {} });
  }

  if (s.state === "menu") {
    if (num === 1) {
      const t = await productList(owner, cur, s, role);
      await reply(t);
      return saveSession(owner, phone, { state: "browsing", data: s.data });
    }
    if (num === 2) {
      const rows = await db.select().from(ordersTable).where(and(eq(ordersTable.customerPhone, phone), eq(ordersTable.ownerId, owner))).orderBy(desc(ordersTable.createdAt)).limit(5);
      await reply(M.historyText(cur, rows));
      return;
    }
    if (num === 3) {
      const [o] = await db.select().from(ordersTable).where(and(eq(ordersTable.customerPhone, phone), eq(ordersTable.ownerId, owner))).orderBy(desc(ordersTable.createdAt)).limit(1);
      await reply(M.trackText(cur, o));
      return;
    }
    if (num === 4) {
      const [o] = await db.select().from(ordersTable).where(and(eq(ordersTable.ownerId, owner), eq(ordersTable.customerPhone, phone), eq(ordersTable.paymentStatus, "unpaid"), eq(ordersTable.status, "pending"))).orderBy(desc(ordersTable.createdAt)).limit(1);
      if (!o) { await reply("ℹ️ You have no order waiting for payment.\n\n" + M.footerNav); return; }
      await reply(M.askProof(o.orderNumber));
      return saveSession(owner, phone, { state: "awaiting_payment", data: { orderId: o.id } });
    }
    return greetAndMenu();
  }

  if (s.state === "browsing") {
    const id = !Number.isNaN(num) ? s.data.list?.[num - 1] : undefined;
    if (!id) { await reply(M.invalidChoice("Please reply with a *product number* from the list.")); return; }
    const [p] = await db.select().from(productsTable).where(eq(productsTable.id, id));
    if (!p || !p.active || p.stock < 1) { await reply("😔 That product is no longer available.\n\n" + M.footerNav); return; }
    await reply(M.productDetailText(cur, { ...p, price: String(priceFor(p, role)) }));
    return saveSession(owner, phone, { state: "qty", data: { ...s.data, pending: id } });
  }

  if (s.state === "qty") {
    const [p] = s.data.pending ? await db.select().from(productsTable).where(eq(productsTable.id, s.data.pending)) : [];
    if (!p) return greetAndMenu();
    if (Number.isNaN(num) || num < 1) { await reply(M.invalidChoice("Please reply with a quantity such as *1* or *2*.")); return; }
    const cart = [...(s.data.cart ?? [])];
    const existing = cart.find((c) => c.productId === p.id);
    const newQty = (existing?.quantity ?? 0) + num;
    if (newQty > p.stock) { await reply("⚠️ Only *" + p.stock + "* available right now. Please reply with a smaller quantity."); return; }
    if (existing) existing.quantity = newQty; else cart.push({ productId: p.id, quantity: num });
    const sum = await cartSummary(cart, cur, role);
    await reply(M.cartText(cur, sum.text.split("\n"), sum.total, true));
    return saveSession(owner, phone, { state: "cart", data: { cart } });
  }

  if (s.state === "cart") {
    const cart = s.data.cart ?? [];
    if (num === 1) {
      const t = await productList(owner, cur, s, role);
      await reply(t);
      return saveSession(owner, phone, { state: "browsing", data: s.data });
    }
    if (num === 3) {
      await reply("🗑️ Your cart has been cleared.\n\n" + menuText(settings.storeName));
      return saveSession(owner, phone, { state: "menu", data: {} });
    }
    if (num === 2) {
      if (!cart.length) { await reply("🛒 Your cart is empty.\n\n🛍️ *1*  Browse products"); return; }
      try {
        const order = await placeOrder(owner, phone, cust.name ?? name, cart, role, opts.accountId);
        return await sendPayment(order);
      } catch (e) {
        if (e instanceof StockError) { await reply(M.notAvailable(e.message)); return; }
        throw e;
      }
    }
    await reply(M.invalidChoice("Reply *1* to add more, *2* to checkout, *3* to clear the cart."));
    return;
  }
  return greetAndMenu();
}
