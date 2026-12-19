import { Router, type IRouter } from "express";
import { db, messagesTable, settingsTable, ordersTable } from "@workspace/db";
import { and, asc, desc, eq } from "drizzle-orm";
import { SimulateIncomingMessageBody, UpdateSettingsBody } from "@workspace/api-zod";
import { ownerOf, userOf, ownerSettings } from "../lib/tenant";
import { listAccounts, addAccount, updateAccount, removeAccount, connectAccount, disconnectAccount, getStatus, setIncomingHandler } from "../lib/whatsapp";
import { handleIncoming } from "../lib/bot";
import crypto from "node:crypto";
import { isPaymentConfigured, webhookSecret } from "../lib/payment";
import { approvePayment, submitPaymentProof } from "../lib/orders";
import { sendMessage } from "../lib/whatsapp";
import { gmailStatus } from "../lib/gmailVerify";
import { logger } from "../lib/logger";

setIncomingHandler(handleIncoming);
const router: IRouter = Router();
export const paymentsRouter: IRouter = Router();
const toMsg = (m: typeof messagesTable.$inferSelect) => ({ ...m, createdAt: m.createdAt.toISOString() });

router.get("/whatsapp/status", (req, res) => { res.json(getStatus(ownerOf(req))); });

const wrap = (fn: (req: import("express").Request) => Promise<unknown> | unknown): import("express").RequestHandler => async (req, res) => {
  try { res.json(await fn(req)); } catch (e) { res.status(400).json({ error: (e as Error).message }); }
};
const roleOf = (v: unknown) => (v === "promo" || v === "reseller" ? v : "customer") as "customer" | "reseller" | "promo";
router.get("/whatsapp/accounts", async (req, res) => {
  const owner = ownerOf(req);
  if (!listAccounts(owner).length) await addAccount(owner, "Main number", "customer");
  res.json(listAccounts(owner));
});
router.post("/whatsapp/accounts", wrap((req) => {
  const u = userOf(req);
  if (!u.isAdmin && (u.expired || listAccounts(u.id).length >= u.maxNumbers)) throw new Error(u.expired ? "Your plan has expired. Contact the admin to renew." : "Your plan allows " + u.maxNumbers + " WhatsApp number(s). Contact the admin to upgrade.");
  return addAccount(u.id, String(req.body?.label ?? "").trim() || "New number", roleOf(req.body?.role));
}));
router.patch("/whatsapp/accounts/:id", wrap((req) => updateAccount(ownerOf(req), Number(req.params.id), {
  ...(typeof req.body?.label === "string" && req.body.label.trim() ? { label: req.body.label.trim() } : {}),
  ...(req.body?.role ? { role: roleOf(req.body.role) } : {}),
  ...(typeof req.body?.replyOn === "boolean" ? { replyOn: req.body.replyOn } : {}),
  ...(typeof req.body?.promoOn === "boolean" ? { promoOn: req.body.promoOn } : {}),
  ...("promoGroupJid" in (req.body ?? {}) ? { promoGroupJid: typeof req.body.promoGroupJid === "string" ? req.body.promoGroupJid : null, promoGroupName: typeof req.body.promoGroupName === "string" ? req.body.promoGroupName : null } : {}),
  ...(req.body?.promoAudience ? { promoAudience: req.body.promoAudience === "reseller" ? "reseller" as const : "customer" as const } : {}),
})));
router.post("/whatsapp/accounts/:id/connect", wrap((req) => connectAccount(ownerOf(req), Number(req.params.id))));
router.post("/whatsapp/accounts/:id/disconnect", wrap((req) => disconnectAccount(ownerOf(req), Number(req.params.id))));
router.delete("/whatsapp/accounts/:id", wrap(async (req) => { await removeAccount(ownerOf(req), Number(req.params.id)); return { ok: true }; }));

router.get("/whatsapp/messages", async (req, res) => {
  const phone = typeof req.query.phone === "string" && req.query.phone ? req.query.phone : null;
  const own = eq(messagesTable.ownerId, ownerOf(req));
  const rows = await db.select().from(messagesTable).where(phone ? and(own, eq(messagesTable.phone, phone)) : own).orderBy(desc(messagesTable.id)).limit(200);
  res.json(rows.reverse().map(toMsg));
});

router.post("/whatsapp/simulate", async (req, res) => {
  const b = SimulateIncomingMessageBody.parse(req.body);
  const owner = ownerOf(req);
  const before = await db.select({ id: messagesTable.id }).from(messagesTable).where(eq(messagesTable.ownerId, owner)).orderBy(desc(messagesTable.id)).limit(1);
  const lastId = before[0]?.id ?? 0;
  await handleIncoming(b.phone, b.name?.trim() || null, b.text, { simulated: true, ownerId: owner });
  const rows = await db.select().from(messagesTable).where(eq(messagesTable.ownerId, owner)).orderBy(asc(messagesTable.id));
  res.json(rows.filter((m) => m.id > lastId && m.direction === "out" && m.phone === b.phone).map(toMsg));
});

async function loadSettings(owner: string) {
  const v = await ownerSettings(owner);
  return { storeName: v.storeName, currency: v.currency, greetingTemplate: v.greetingTemplate, adminPhone: v.adminPhone, paymentInstructions: v.paymentInstructions, paymentQrImage: v.paymentQrImage, upiId: v.upiId, binanceId: v.binanceId ?? null, bep20Address: v.bep20Address ?? null, usdtRate: v.usdtRate ? Number(v.usdtRate) : null, paymentConfigured: !!v.paymentQrImage || !!v.upiId, autoPaymentConnected: isPaymentConfigured() || gmailStatus(owner).active, autoDeliverOnObserved: v.autoDeliverOnObserved };
}
router.get("/settings", async (req, res) => { res.json(await loadSettings(ownerOf(req))); });
router.put("/settings", async (req, res) => {
  const b = UpdateSettingsBody.parse(req.body);
  const { usdtRate, ...rest } = b;
  const vals = { ...rest, ...(usdtRate !== undefined ? { usdtRate: usdtRate === null ? null : usdtRate.toFixed(2) } : {}) };
  await ownerSettings(ownerOf(req));
  await db.update(settingsTable).set(vals).where(eq(settingsTable.ownerId, ownerOf(req)));
  res.json(await loadSettings(ownerOf(req)));
});

// YouPI PG webhook. Verified with HMAC-SHA256 over the raw body using YOUPI_WEBHOOK_SECRET.
paymentsRouter.post("/payments/webhook", async (req, res) => {
  const secret = webhookSecret();
  if (!secret) { res.status(503).json({ error: "Payments not configured" }); return; }
  const raw = (req as unknown as { rawBody?: Buffer }).rawBody;
  const sig = (req.header("x-gateway-signature") ?? "").replace(/^sha256=/, "");
  const expected = raw ? crypto.createHmac("sha256", secret).update(raw).digest("hex") : "";
  const ok = sig.length === expected.length && expected !== "" && crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected));
  if (!ok) { res.status(401).json({ error: "Invalid signature" }); return; }
  const b = req.body as { event?: string; settlementState?: string; orderId?: string; paymentId?: string; amountPaise?: number | string; utr?: string; method?: string };
  const [o] = b.orderId ? await db.select().from(ordersTable).where(eq(ordersTable.orderNumber, b.orderId)) : [];
  if (!o || (o.paymentRef && b.paymentId && o.paymentRef !== b.paymentId)) { logger.warn({ orderId: b.orderId }, "payment webhook for unknown order"); res.json({ ok: false }); return; }
  if (Number(b.amountPaise) !== Math.round(Number(o.total) * 100)) { logger.warn({ orderId: b.orderId }, "payment webhook amount mismatch"); res.json({ ok: false }); return; }
  if (o.paymentStatus === "paid" || o.status === "cancelled") { res.json({ ok: true }); return; }
  const reconciled = b.event === "RECONCILED" && b.settlementState === "RECONCILED";
  const observed = b.event === "OBSERVED_SUCCESS" || b.event === "SUCCESS";
  if (!reconciled && !observed) { res.json({ ok: true }); return; }
  const st = await ownerSettings(o.ownerId);
  if (reconciled || st?.autoDeliverOnObserved) {
    await approvePayment(o.id);
  } else {
    await submitPaymentProof(o.id, "Auto-detected payment, UTR " + (b.utr ?? "n/a"));
  }
  res.json({ ok: true });
});

export default router;
