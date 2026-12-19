import { db, productsTable, promoPostsTable } from "@workspace/db";
import { and, desc, eq, gt, isNotNull } from "drizzle-orm";
import { logger } from "./logger";
import { getUser } from "./tenant";
import { ownersWithPosting, postingTargets, anyPostingNumber, salesPhone, sendToGroup, listAccounts } from "./whatsapp";
import { LINE, money } from "./messages";

// 6-7 community posts a day at different, unpredictable times (08:00-23:59 IST). The plan for a day is
// derived from the date, so it stays the same across restarts.
const WINDOW_START = 8 * 60;
const WINDOW_END = 24 * 60;
const LATE_SKIP_MIN = 45;

const ist = () => {
  const p = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date());
  const g = (t: string) => p.find((x) => x.type === t)!.value;
  return { day: g("year") + "-" + g("month") + "-" + g("day"), minutes: Number(g("hour")) * 60 + Number(g("minute")) };
};
function rng(seed: string) {
  let h = 2166136261;
  for (const c of seed) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); }
  return () => { h += 0x6d2b79f5; let t = h; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
export function planForDay(day: string, owner = ""): number[] {
  const r = rng("promo-" + day + owner);
  const n = r() < 0.5 ? 6 : 7;
  const seg = (WINDOW_END - WINDOW_START) / n;
  return Array.from({ length: n }, (_, i) => Math.round(WINDOW_START + i * seg + 10 + r() * (seg - 20)));
}

const OPENERS = ["🔥 *Today's deal!*", "🎯 *Top pick for you!*", "✨ *Special offer!*", "⚡ *Grab it now!*", "💥 *Hot deal!*"];
const CLOSERS = ["🛒 *Buy now:*", "👉 *Order here:*", "💬 *Tap to order on WhatsApp:*"];
const pick = <T,>(a: T[]) => a[Math.floor(Math.random() * a.length)];

type Prod = { name: string; description: string | null; price: string; resellerPrice: string | null };
type Audience = "customer" | "reseller";
const priceOf = (p: Prod, aud: Audience) => Number(aud === "reseller" && p.resellerPrice !== null ? p.resellerPrice : p.price);

function buildPost(p: Prod, aud: Audience, phone: string) {
  return [
    pick(OPENERS), LINE, "🔥 *" + p.name + "*", ...(p.description ? ["📝 " + p.description] : []),
    "💰 " + (aud === "reseller" ? "Reseller price" : "Price") + ": *" + money("₹", priceOf(p, aud)) + "*", "⚡ Instant delivery on WhatsApp", LINE,
    pick(CLOSERS), "https://wa.me/" + phone + "?text=Hi",
  ].join("\n");
}

export const istNow = ist;
const fmt = (m: number) => String(Math.floor(m / 60)).padStart(2, "0") + ":" + String(m % 60).padStart(2, "0");

async function rankedProducts(owner: string) {
  const products = await db.select().from(productsTable).where(and(eq(productsTable.ownerId, owner), eq(productsTable.active, true), gt(productsTable.stock, 0)));
  // Promote the product that was promoted longest ago first.
  const recent = await db.select({ productId: promoPostsTable.productId }).from(promoPostsTable).where(and(eq(promoPostsTable.ownerId, owner), isNotNull(promoPostsTable.productId))).orderBy(desc(promoPostsTable.id)).limit(50);
  const rank = new Map<number, number>();
  recent.forEach((r, idx) => { if (r.productId !== null && !rank.has(r.productId)) rank.set(r.productId, idx); });
  products.sort((a, b) => (rank.get(b.id) ?? 999) - (rank.get(a.id) ?? 999));
  return products;
}

export async function getPromoOverview(owner: string) {
  const { day, minutes } = ist();
  const plan = planForDay(day, owner);
  const rows = await db.select().from(promoPostsTable).where(and(eq(promoPostsTable.ownerId, owner), eq(promoPostsTable.day, day)));
  const names = new Map((await db.select({ id: productsTable.id, name: productsTable.name }).from(productsTable).where(eq(productsTable.ownerId, owner))).map((p) => [p.id, p.name]));
  const bySlot = new Map(rows.map((r) => [r.slot, r]));
  const slots = plan.map((m, i) => {
    const r = bySlot.get(i);
    const status = r ? (r.productId !== null ? "posted" : "skipped") : minutes >= m ? "due" : "upcoming";
    return { slot: i, time: fmt(m), status, product: r?.productId != null ? names.get(r.productId) ?? "Deleted product" : null, postedAt: r ? r.postedAt : null };
  });
  const manual = rows.filter((r) => r.slot >= 100 && r.productId !== null).map((r) => ({ time: new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit" }).format(r.postedAt), product: names.get(r.productId!) ?? "Deleted product" }));
  const ranked = await rankedProducts(owner);
  const previews = (["customer", "reseller"] as const).flatMap((aud) => {
    const ph = salesPhone(owner, aud);
    return ph ? ranked.map((p) => ({ id: p.id, audience: aud, text: buildPost(p, aud, ph) })) : [];
  });
  const targets = listAccounts(owner).filter((a) => a.promoOn && a.promoGroupJid).map((a) => ({ id: a.id, label: a.label, group: a.promoGroupName, audience: a.promoAudience, connected: a.state === "connected" }));
  return { slots, manual, next: ranked[0] ? { productId: ranked[0].id, name: ranked[0].name } : null, previews, products: ranked.map((p) => ({ id: p.id, name: p.name })), targets, groupNumbers: listAccounts(owner).filter((a) => a.promoGroupJid).map((a) => ({ id: a.id, label: a.label, group: a.promoGroupName, connected: a.state === "connected" })) };
}

// Sends one product to every connected posting number (or only the chosen one). Returns how many groups got it.
async function postProduct(owner: string, p: Prod, accountId?: number) {
  const list = postingTargets(owner).filter((a) => !accountId || a.id === accountId);
  let sent = 0;
  for (const a of list) {
    const aud = a.promo.audience;
    const ph = salesPhone(owner, aud);
    if (!ph) { logger.warn({ account: a.id }, "no selling number connected for promo link"); continue; }
    try { await sendToGroup(owner, a.id, a.promo.groupJid!, buildPost(p, aud, ph)); sent++; }
    catch (err) { logger.error({ err, account: a.id }, "community promo failed"); }
  }
  return sent;
}

// Your own post (text and/or image) sent at the same moment to the group of every chosen number.
export async function sendCustomPost(owner: string, text: string, image: string | undefined, accountIds: number[]) {
  const chosen = listAccounts(owner).filter((a) => accountIds.includes(a.id) && a.promoGroupJid);
  if (!chosen.length) throw new Error("Choose at least one number that has a group.");
  if (!text.trim() && !image) throw new Error("Write something or add an image.");
  const results = await Promise.allSettled(chosen.map((a) => sendToGroup(owner, a.id, a.promoGroupJid!, text.trim(), image)));
  const sent = results.filter((r) => r.status === "fulfilled").length;
  results.forEach((r, i) => { if (r.status === "rejected") logger.error({ err: r.reason, account: chosen[i].id }, "custom post failed"); });
  if (!sent) throw new Error("Nothing was sent. Check that the chosen numbers are connected.");
  return { sent, total: chosen.length };
}

export async function sendPromoNow(owner: string, productId?: number, accountId?: number) {
  const ranked = await rankedProducts(owner);
  const p = productId ? ranked.find((x) => x.id === productId) : ranked[0];
  if (!p) throw new Error("No active in-stock product to promote.");
  if (!anyPostingNumber(owner)) throw new Error("Turn on posting for a number and choose its group first.");
  const sent = await postProduct(owner, p, accountId);
  if (!sent) throw new Error("Nothing was sent. Check the posting number is connected and a selling number is connected for the link.");
  const { day } = ist();
  const rows = await db.select({ slot: promoPostsTable.slot }).from(promoPostsTable).where(and(eq(promoPostsTable.ownerId, owner), eq(promoPostsTable.day, day)));
  await db.insert(promoPostsTable).values({ ownerId: owner, day, slot: Math.max(99, ...rows.map((r) => r.slot)) + 1, productId: p.id });
  return p.name;
}

async function runOwnerTick(owner: string) {
  if (!postingTargets(owner).length) return;
  const { day, minutes } = ist();
  const plan = planForDay(day, owner);
  const done = new Set((await db.select({ slot: promoPostsTable.slot }).from(promoPostsTable).where(and(eq(promoPostsTable.ownerId, owner), eq(promoPostsTable.day, day)))).map((r) => r.slot));
  for (let i = 0; i < plan.length; i++) {
    if (done.has(i) || minutes < plan[i]) continue;
    const late = minutes - plan[i] > LATE_SKIP_MIN;
    const claimed = await db.insert(promoPostsTable).values({ ownerId: owner, day, slot: i }).onConflictDoNothing().returning({ id: promoPostsTable.id });
    if (!claimed.length || late) continue;
    const products = await rankedProducts(owner);
    if (!products.length) continue;
    const p = products[0];
    if (await postProduct(owner, p)) {
      await db.update(promoPostsTable).set({ productId: p.id }).where(eq(promoPostsTable.id, claimed[0].id));
      logger.info({ product: p.name, slot: i, owner }, "community promo posted");
    }
    break; // at most one slot per tick
  }
}

export async function runPromoTick() {
  for (const owner of ownersWithPosting()) {
    const u = await getUser(owner);
    if (!u || u.status === "suspended") continue;
    await runOwnerTick(owner).catch((err) => logger.error({ err, owner }, "promo tick failed"));
  }
}

export function startPromo() {
  setInterval(() => { runPromoTick().catch((err) => logger.error({ err }, "promo tick failed")); }, 60000);
}
