import { ReplitConnectors } from "@replit/connectors-sdk";
import { db, ordersTable, paymentEmailsTable, usersTable, planOrdersTable } from "@workspace/db";
import { getUser, ADMIN_EMAIL } from "./tenant";
import { activatePlan, pendingPlanOrders, markPaid } from "./plans";
import { and, eq, gte, inArray } from "drizzle-orm";
import { approvePayment } from "./orders";
import { logger } from "./logger";

// Reads ONLY FamApp "Money Received" emails and Binance USDT deposit emails.
// An order is approved automatically when the UTR the customer sent is found in such an email
// for exactly the order amount, received after the order was placed.
const QUERY = 'from:no-reply@famapp.in subject:"You received" newer_than:2d';
const POLL_MS = 20000;

const connectors = new ReplitConnectors();
type St = { lastOk: Date | null; lastError: string | null; idle: boolean };
const states = new Map<string, St>();
const st = (o: string) => { let x = states.get(o); if (!x) { x = { lastOk: null, lastError: null, idle: true }; states.set(o, x); } return x; };
export const gmailStatus = (owner: string) => { const x = st(owner); return { active: x.idle ? !x.lastError : !!x.lastOk && Date.now() - x.lastOk.getTime() < 120000, lastOk: x.lastOk, lastError: x.lastError }; };

// Each store reads its own mailbox: the admin through the workspace Gmail connection, everyone else through their own Google sign-in.
const tokens = new Map<string, { token: string; exp: number }>();
async function accessToken(owner: string, refresh: string, cid: string, csec: string) {
  const c = tokens.get(owner);
  if (c && c.exp > Date.now() + 60000) return c.token;
  const r = await fetch("https://oauth2.googleapis.com/token", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ client_id: cid, client_secret: csec, refresh_token: refresh, grant_type: "refresh_token" }) });
  const j = (await r.json()) as { access_token?: string; expires_in?: number; error?: string };
  if (!r.ok || !j.access_token) {
    if (j.error === "invalid_grant") await db.update(usersTable).set({ gmailRefreshToken: null }).where(eq(usersTable.clerkUserId, owner));
    throw new Error("Google login expired. Connect Gmail again." + (j.error ? " (" + j.error + ")" : ""));
  }
  tokens.set(owner, { token: j.access_token, exp: Date.now() + (j.expires_in ?? 3600) * 1000 });
  return j.access_token;
}
export const forgetToken = (owner: string) => tokens.delete(owner);

type Fetcher = (path: string) => Promise<unknown>;
async function fetcherFor(owner: string): Promise<Fetcher | null> {
  const u = await getUser(owner);
  if (!u) return null;
  if (u.isAdmin) return async (path) => { const r = await connectors.proxy("google-mail", path, { method: "GET" }); if (!r.ok) throw new Error("Gmail API " + r.status); return r.json(); };
  if (!u.gmailRefreshToken) return null;
  const refresh = u.gmailRefreshToken;
  return async (path) => {
    const r = await fetch("https://gmail.googleapis.com" + path, { headers: { authorization: "Bearer " + (await accessToken(owner, refresh, u.googleClientId ?? "", u.googleClientSecret ?? "")) } });
    if (!r.ok) throw new Error("Gmail API " + r.status);
    return r.json();
  };
}

interface Credit { id: string; amount: number; utr: string; at: number }
const REF = /^(?=.*\d)[A-Z0-9]{8,30}$/i;

function bodyText(p: { body?: { data?: string }; parts?: unknown[] }): string {
  let t = p.body?.data ? Buffer.from(p.body.data, "base64url").toString() + "\n" : "";
  for (const q of (p.parts ?? []) as { body?: { data?: string }; parts?: unknown[] }[]) t += bodyText(q);
  return t;
}

const seen = new Map<string, Credit | null>();
const binSeen = new Map<string, Deposit | null>();
interface Deposit { id: string; amount: number; at: number }
type Msg = { internalDate?: string; payload: { headers: { name: string; value: string }[]; body?: { data?: string }; parts?: unknown[] } };
const list = async (api: Fetcher, q: string) => ((await api("/gmail/v1/users/me/messages?maxResults=25&q=" + encodeURIComponent(q))) as { messages?: { id: string }[] }).messages ?? [];
const full = async (api: Fetcher, id: string) => (await api("/gmail/v1/users/me/messages/" + id + "?format=full")) as Msg;
const clean = (t: string) => t.replace(/<style[\s\S]*?<\/style>/gi, " ").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

async function fetchCredits(owner: string, api: Fetcher): Promise<Credit[]> {
  const out: Credit[] = [];
  for (const m of await list(api, QUERY)) {
    const k = owner + ":" + m.id;
    if (!seen.has(k)) {
      const j = await full(api, m.id);
      const from = j.payload.headers.find((h) => h.name.toLowerCase() === "from")?.value ?? "";
      const text = clean(bodyText(j.payload));
      const amt = text.match(/received\s*₹\s*([\d,]+(?:\.\d+)?)/i);
      const utr = text.match(/(?:UTR|Ref(?:erence)?(?:\s*(?:ID|No\.?|Number))?|Transaction\s*ID)\s*:?\s*([A-Z0-9]{8,30})/i);
      seen.set(k, /@famapp\.in/i.test(from) && amt ? { id: m.id, amount: Number(amt[1].replace(/,/g, "")), utr: utr && REF.test(utr[1]) ? utr[1].toUpperCase() : "MAIL-" + m.id, at: Number(j.internalDate ?? 0) } : null);
    }
    const c = seen.get(k);
    if (c) out.push(c);
  }
  return out;
}

// USDT deposits: Binance "deposit confirmed / received" emails. Matched on the unique USDT amount of the order.
const BIN_QUERY = 'from:binance.com (deposit OR received OR credited) newer_than:2d';
async function fetchDeposits(owner: string, api: Fetcher): Promise<Deposit[]> {
  const out: Deposit[] = [];
  for (const m of await list(api, BIN_QUERY)) {
    const k = owner + ":" + m.id;
    if (!binSeen.has(k)) {
      const j = await full(api, m.id);
      const h = (n: string) => j.payload.headers.find((x) => x.name.toLowerCase() === n)?.value ?? "";
      const text = clean(h("subject") + " " + bodyText(j.payload));
      const amt = text.match(/([\d,]+(?:\.\d+)?)\s*USDT/i);
      const ok = /@([a-z0-9.-]+\.)?binance\.com/i.test(h("from")) && /deposit|received|credited/i.test(text) && !/withdraw/i.test(h("subject")) && amt;
      binSeen.set(k, ok ? { id: m.id, amount: Number(amt![1].replace(/,/g, "")), at: Number(j.internalDate ?? 0) } : null);
    }
    const d = binSeen.get(k);
    if (d) out.push(d);
  }
  return out;
}

async function checkUsdt(owner: string, api: Fetcher, pending: (typeof ordersTable.$inferSelect)[]) {
  const usdt = pending.filter((o) => o.payMethod === "usdt" && o.usdtAmount);
  if (!usdt.length) return;
  const deposits = await fetchDeposits(owner, api);
  for (const o of usdt) {
    const d = deposits.find((x) => Math.abs(x.amount - Number(o.usdtAmount)) < 0.00005 && x.at >= o.createdAt.getTime() - 60000);
    if (!d) continue;
    const ref = "BINANCE-" + owner.slice(-6) + "-" + d.id;
    const [dup] = await db.select({ id: ordersTable.id }).from(ordersTable).where(eq(ordersTable.paymentRef, ref));
    if (dup) continue;
    await db.update(ordersTable).set({ paymentRef: ref }).where(eq(ordersTable.id, o.id));
    const r = await approvePayment(o.id);
    logger.info({ order: o.orderNumber, ok: !("error" in r) }, "payment auto-verified from Binance email");
  }
}

async function checkOwner(owner: string, pending: (typeof ordersTable.$inferSelect)[]) {
  const x = st(owner);
  const api = await fetcherFor(owner);
  if (!api) { x.idle = true; x.lastError = "Gmail is not connected."; return; }
  x.idle = false;
  await checkUsdt(owner, api, pending);
  const credits = await fetchCredits(owner, api);
  x.lastOk = new Date(); x.lastError = null;
  for (const c of credits) {
    await db.insert(paymentEmailsTable).values({ ownerId: owner, emailId: c.id, amount: c.amount.toFixed(2), utr: c.utr.startsWith("MAIL-") ? null : c.utr, receivedAt: new Date(c.at) }).onConflictDoNothing();
  }
  for (const o of pending) {
    // Order amounts carry unique paise, so the amount alone identifies the order; the email must arrive after the order.
    const c = credits.find((y) => Math.abs(y.amount - Number(o.total)) < 0.005 && y.at >= o.createdAt.getTime() - 60000);
    if (!c) continue;
    const [used] = await db.select({ orderId: paymentEmailsTable.orderId }).from(paymentEmailsTable).where(and(eq(paymentEmailsTable.ownerId, owner), eq(paymentEmailsTable.emailId, c.id)));
    if (used?.orderId) continue;
    const ref = owner.slice(-6) + "-" + c.utr;
    const [dup] = await db.select({ id: ordersTable.id }).from(ordersTable).where(and(eq(ordersTable.ownerId, owner), eq(ordersTable.paymentRef, ref)));
    if (dup) continue;
    await db.update(ordersTable).set({ paymentRef: ref }).where(eq(ordersTable.id, o.id));
    const r = await approvePayment(o.id);
    if (!("error" in r)) await db.update(paymentEmailsTable).set({ orderId: o.id }).where(and(eq(paymentEmailsTable.ownerId, owner), eq(paymentEmailsTable.emailId, c.id)));
    logger.info({ order: o.orderNumber, ok: !("error" in r) }, "payment auto-verified from FamApp email");
  }
}

// Plan purchases are paid to the admin, so they are matched against the admin mailbox.
async function checkPlanPayments() {
  const pend = (await pendingPlanOrders()).filter((o) => o.createdAt.getTime() > Date.now() - 2 * 86400000);
  if (!pend.length) return;
  const [a] = await db.select({ id: usersTable.clerkUserId }).from(usersTable).where(eq(usersTable.email, ADMIN_EMAIL));
  if (!a) return;
  const api = await fetcherFor(a.id);
  if (!api) return;
  const deposits = pend.some((o) => o.method === "usdt") ? await fetchDeposits(a.id, api) : [];
  const credits = pend.some((o) => o.method !== "usdt") ? await fetchCredits(a.id, api) : [];
  for (const o of pend.filter((x) => x.method === "usdt" && x.usdtAmount)) {
    const d = deposits.find((x) => Math.abs(x.amount - Number(o.usdtAmount)) < 0.00005 && x.at >= o.createdAt.getTime() - 60000);
    if (!d) continue;
    const ref = "PLAN-BIN-" + d.id;
    const [dup] = await db.select({ id: planOrdersTable.id }).from(planOrdersTable).where(eq(planOrdersTable.ref, ref));
    if (dup) continue;
    await markPaid(o.id, ref);
    await activatePlan(o.userId, o.planKey);
    logger.info({ planOrder: o.id, plan: o.planKey }, "plan payment verified from Binance email");
  }
  for (const o of pend.filter((x) => x.method !== "usdt")) {
    const c = credits.find((y) => Math.abs(y.amount - Number(o.amount)) < 0.005 && y.at >= o.createdAt.getTime() - 60000);
    if (!c) continue;
    const ref = "PLAN-" + c.id;
    const [dup] = await db.select({ id: planOrdersTable.id }).from(planOrdersTable).where(eq(planOrdersTable.ref, ref));
    if (dup) continue;
    await markPaid(o.id, ref);
    await activatePlan(o.userId, o.planKey);
    logger.info({ planOrder: o.id, plan: o.planKey }, "plan payment verified from FamApp email");
  }
}

export async function checkGmailPayments() {
  try { await checkPlanPayments(); } catch (err) { logger.error({ err }, "plan payment check failed"); }
  // A mailbox is opened only while one of that store's orders is waiting for payment.
  const pending = await db.select().from(ordersTable).where(and(inArray(ordersTable.paymentStatus, ["unpaid", "submitted"]), eq(ordersTable.status, "pending"), gte(ordersTable.createdAt, new Date(Date.now() - 2 * 86400000))));
  const by = new Map<string, typeof pending>();
  for (const o of pending) by.set(o.ownerId, [...(by.get(o.ownerId) ?? []), o]);
  // Many stores are checked at the same time (5 at once) so one slow mailbox never delays the others.
  const queue = [...by];
  await Promise.all(Array.from({ length: Math.min(5, queue.length) }, async () => {
    for (let it = queue.shift(); it; it = queue.shift()) {
      const [owner, os] = it;
      try { await checkOwner(owner, os); } catch (err) { st(owner).lastError = String(err); logger.error({ err, owner }, "gmail payment check failed"); }
    }
  }));
  for (const [owner, x] of states) if (!by.has(owner)) x.idle = true;
}

export function startGmailVerifier() {
  const tick = async () => {
    try { await checkGmailPayments(); } catch (err) { logger.error({ err }, "gmail payment check failed"); }
    setTimeout(tick, POLL_MS);
  };
  setTimeout(tick, 5000);
}
