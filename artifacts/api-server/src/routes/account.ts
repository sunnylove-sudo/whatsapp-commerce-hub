import { Router, type IRouter, type Request } from "express";
import crypto from "node:crypto";
import QRCode from "qrcode";
import { db, usersTable, productsTable, waAccountsTable, planOrdersTable } from "@workspace/db";
import { and, desc, eq, sql } from "drizzle-orm";
import { getUser, userOf, ownerOf, ownerSettings, ADMIN_EMAIL } from "../lib/tenant";
import { PLANS } from "../lib/plans";
import { forgetToken } from "../lib/gmailVerify";
import { requireAdmin } from "../middlewares/requireOwner";

const router: IRouter = Router();
export const gmailCallbackRouter: IRouter = Router();

const hostOf = (req: Request) => String(req.header("x-forwarded-host") ?? req.header("host") ?? "").split(",")[0].trim();
const redirectUri = (req: Request) => {
  if (process.env.GMAIL_REDIRECT_URI) return process.env.GMAIL_REDIRECT_URI;
  const host = hostOf(req);
  if (host) return `https://${host}/api/gmail/callback`;
  return "https://digitalsunny.org/api/gmail/callback";
};
const secret = () => process.env.SESSION_SECRET ?? "";
const sign = (p: string) => crypto.createHmac("sha256", secret()).update(p).digest("base64url");

router.get("/me", async (req, res) => {
  const u = userOf(req);
  const [p] = await db.select({ n: sql<number>`count(*)::int` }).from(productsTable).where(eq(productsTable.ownerId, u.id));
  const [w] = await db.select({ n: sql<number>`count(*)::int` }).from(waAccountsTable).where(eq(waAccountsTable.ownerId, u.id));
  res.json({
    email: u.email, name: u.name, plan: u.plan, maxNumbers: u.maxNumbers, maxProducts: u.maxProducts, activeUntil: u.activeUntil?.toISOString() ?? null,
    status: u.status, isAdmin: u.isAdmin, expired: u.expired, numbers: w.n, products: p.n,
    gmail: { connected: u.isAdmin || !!u.gmailRefreshToken, workspace: u.isAdmin, email: u.gmailEmail, available: !!(u.googleClientId && u.googleClientSecret), redirectUri: redirectUri(req) },
  });
});

router.post("/gmail/credentials", async (req, res) => {
  const id = String(req.body?.clientId ?? "").trim(), sec = String(req.body?.clientSecret ?? "").trim();
  if (!id || !sec || id.length > 300 || sec.length > 300) { res.status(400).json({ error: "Enter both Client ID and Client Secret." }); return; }
  await db.update(usersTable).set({ googleClientId: id, googleClientSecret: sec, gmailRefreshToken: null, gmailEmail: null }).where(eq(usersTable.clerkUserId, ownerOf(req)));
  forgetToken(ownerOf(req));
  res.json({ ok: true });
});

router.get("/plans", async (req, res) => {
  const u = userOf(req);
  const [open] = await db.select().from(planOrdersTable).where(and(eq(planOrdersTable.userId, u.id), eq(planOrdersTable.status, "pending"))).orderBy(desc(planOrdersTable.id)).limit(1);
  const [paid] = await db.select().from(planOrdersTable).where(and(eq(planOrdersTable.userId, u.id), eq(planOrdersTable.status, "paid"))).orderBy(desc(planOrdersTable.id)).limit(1);
  res.json({ plans: PLANS, current: { plan: u.plan, activeUntil: u.activeUntil?.toISOString() ?? null, expired: u.expired },
    open: open && Date.now() - open.createdAt.getTime() < 2 * 86400000 ? { id: open.id, planKey: open.planKey, amount: Number(open.amount) } : null,
    usdt: !!(await (async () => { const [a] = await db.select({ id: usersTable.clerkUserId }).from(usersTable).where(eq(usersTable.email, ADMIN_EMAIL)); const s = a ? await ownerSettings(a.id) : null; return s?.bep20Address && Number(s.usdtRate) > 0; })()),
    lastPaidAt: paid?.paidAt?.toISOString() ?? null });
});

// Starts a purchase: a unique amount (extra paise) identifies this payment in the admin mailbox.
router.post("/plans/buy", async (req, res) => {
  const p = PLANS.find((x) => x.key === req.body?.planKey);
  if (!p) { res.status(400).json({ error: "Choose a plan." }); return; }
  const [a] = await db.select({ id: usersTable.clerkUserId }).from(usersTable).where(eq(usersTable.email, ADMIN_EMAIL));
  const s = a ? await ownerSettings(a.id) : null;
  const usdt = req.body?.method === "usdt";
  if (usdt) {
    const rate = Number(s?.usdtRate);
    if (!s?.bep20Address || !(rate > 0)) { res.status(503).json({ error: "USDT payments are not set up yet. Pay by UPI or contact the admin." }); return; }
    await db.update(planOrdersTable).set({ status: "cancelled" }).where(and(eq(planOrdersTable.userId, ownerOf(req)), eq(planOrdersTable.status, "pending")));
    const open = await db.select({ a: planOrdersTable.usdtAmount }).from(planOrdersTable).where(and(eq(planOrdersTable.status, "pending"), eq(planOrdersTable.method, "usdt")));
    const taken = new Set(open.map((x) => Math.round(Number(x.a) * 10000)));
    const base = Math.ceil((p.price / rate) * 100) * 100;
    let k = 1 + Math.floor(Math.random() * 99);
    for (let i = 0; i < 99 && taken.has(base + k); i++) k = (k % 99) + 1;
    const amt = ((base + k) / 10000).toFixed(4);
    const [o] = await db.insert(planOrdersTable).values({ userId: ownerOf(req), planKey: p.key, amount: String(p.price), method: "usdt", usdtAmount: amt }).returning({ id: planOrdersTable.id });
    res.json({ id: o.id, method: "usdt", amount: Number(amt), address: s.bep20Address, binanceId: s.binanceId ?? null });
    return;
  }
  if (!s?.upiId) { res.status(503).json({ error: "Payments are not set up yet. Contact the admin." }); return; }
  await db.update(planOrdersTable).set({ status: "cancelled" }).where(and(eq(planOrdersTable.userId, ownerOf(req)), eq(planOrdersTable.status, "pending")));
  const taken = new Set((await db.select({ a: planOrdersTable.amount }).from(planOrdersTable).where(eq(planOrdersTable.status, "pending"))).map((r) => r.a));
  let amount = "";
  for (let i = 0; i < 200; i++) { const c = (p.price + (1 + Math.floor(Math.random() * 98)) / 100).toFixed(2); if (!taken.has(c)) { amount = c; break; } }
  if (!amount) { res.status(503).json({ error: "Try again in a minute." }); return; }
  const [o] = await db.insert(planOrdersTable).values({ userId: ownerOf(req), planKey: p.key, amount }).returning({ id: planOrdersTable.id });
  const uri = "upi://pay?pa=" + encodeURIComponent(s.upiId) + "&pn=" + encodeURIComponent(s.storeName) + "&am=" + amount + "&cu=INR&tn=" + encodeURIComponent("PLAN" + o.id);
  res.json({ id: o.id, method: "upi", amount: Number(amount), upiId: s.upiId, qr: await QRCode.toDataURL(uri, { width: 320, margin: 1 }) });
});

router.post("/plans/cancel", async (req, res) => {
  await db.update(planOrdersTable).set({ status: "cancelled" }).where(and(eq(planOrdersTable.userId, ownerOf(req)), eq(planOrdersTable.status, "pending")));
  res.json({ ok: true });
});

router.get("/gmail/connect", (req, res) => {
  const u = userOf(req);
  if (!u.googleClientId || !u.googleClientSecret) { res.status(400).json({ error: "Save your Google Client ID and Secret first." }); return; }
  const payload = Buffer.from(JSON.stringify({ u: ownerOf(req), exp: Date.now() + 15 * 60000, n: crypto.randomBytes(6).toString("hex") })).toString("base64url");
  const q = new URLSearchParams({ client_id: u.googleClientId, redirect_uri: redirectUri(req), response_type: "code", access_type: "offline", prompt: "consent", include_granted_scopes: "true", scope: "https://www.googleapis.com/auth/gmail.readonly email", state: payload + "." + sign(payload) });
  res.json({ url: "https://accounts.google.com/o/oauth2/v2/auth?" + q.toString() });
});

router.post("/gmail/disconnect", async (req, res) => {
  await db.update(usersTable).set({ gmailRefreshToken: null, gmailEmail: null }).where(eq(usersTable.clerkUserId, ownerOf(req)));
  forgetToken(ownerOf(req));
  res.json({ ok: true });
});

gmailCallbackRouter.get("/gmail/callback", async (req, res) => {
  const back = (s: string) => res.redirect("/settings?gmail=" + s);
  try {
    const [payload, sig] = String(req.query.state ?? "").split(".");
    if (!payload || !sig || sig.length !== sign(payload).length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(sign(payload)))) return back("error");
    const st = JSON.parse(Buffer.from(payload, "base64url").toString()) as { u: string; exp: number };
    if (st.exp < Date.now() || typeof req.query.code !== "string") return back("error");
    const owner = await getUser(st.u);
    if (!owner?.googleClientId || !owner.googleClientSecret) return back("error");
    const r = await fetch("https://oauth2.googleapis.com/token", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ code: req.query.code, client_id: owner.googleClientId, client_secret: owner.googleClientSecret, redirect_uri: redirectUri(req), grant_type: "authorization_code" }) });
    const t = (await r.json()) as { access_token?: string; refresh_token?: string };
    if (!r.ok || !t.access_token || !t.refresh_token) return back("error");
    const pr = await fetch("https://gmail.googleapis.com/gmail/v1/users/me/profile", { headers: { authorization: "Bearer " + t.access_token } });
    if (!pr.ok) return back("error");
    const email = ((await pr.json()) as { emailAddress?: string }).emailAddress ?? null;
    if (!(await getUser(st.u))) return back("error");
    await db.update(usersTable).set({ gmailRefreshToken: t.refresh_token, gmailEmail: email }).where(eq(usersTable.clerkUserId, st.u));
    forgetToken(st.u);
    back("connected");
  } catch { back("error"); }
});

// Admin only: every registered account and what it uses.
router.get("/admin/users", requireAdmin, async (_req, res) => {
  const r = await db.execute(sql`
    select u.clerk_user_id, u.email, u.name, u.plan, u.max_numbers, u.max_products, u.active_until, u.status, u.gmail_email, u.gmail_refresh_token is not null as gmail, u.created_at,
      (select count(*)::int from wa_accounts w where w.owner_id = u.clerk_user_id) as numbers,
      (select count(*)::int from products p where p.owner_id = u.clerk_user_id) as products,
      (select count(*)::int from orders o where o.owner_id = u.clerk_user_id) as orders
    from users u order by u.created_at desc`);
  res.json({ total: r.rows.length, users: r.rows.map((x) => ({
    id: x.clerk_user_id, email: x.email, name: x.name, plan: x.plan, maxNumbers: x.max_numbers, maxProducts: x.max_products,
    activeUntil: x.active_until ? new Date(String(x.active_until)).toISOString() : null, status: x.status, gmail: !!x.gmail, gmailEmail: x.gmail_email,
    createdAt: new Date(String(x.created_at)).toISOString(), numbers: x.numbers, products: x.products, orders: x.orders,
  })) });
});

router.patch("/admin/users/:id", requireAdmin, async (req, res) => {
  const b = req.body ?? {};
  const set: Partial<typeof usersTable.$inferInsert> = {};
  if (typeof b.plan === "string" && b.plan.trim()) set.plan = b.plan.trim().slice(0, 40);
  for (const k of ["maxNumbers", "maxProducts"] as const) if (b[k] !== undefined) { const n = Number(b[k]); if (!Number.isInteger(n) || n < 0 || n > 1000000) { res.status(400).json({ error: "Limits must be whole numbers." }); return; } set[k] = n; }
  if ("activeUntil" in b) { if (b.activeUntil === null || b.activeUntil === "") set.activeUntil = null; else { const d = new Date(b.activeUntil); if (isNaN(d.getTime())) { res.status(400).json({ error: "Invalid date." }); return; } set.activeUntil = d; } }
  if (b.status === "active" || b.status === "suspended") {
    if (b.status === "suspended" && req.params.id === ownerOf(req)) { res.status(400).json({ error: "You cannot suspend your own admin account." }); return; }
    set.status = b.status;
  }
  if (!Object.keys(set).length) { res.status(400).json({ error: "Nothing to change." }); return; }
  const [u] = await db.update(usersTable).set(set).where(eq(usersTable.clerkUserId, String(req.params.id))).returning({ id: usersTable.clerkUserId });
  if (!u) { res.status(404).json({ error: "User not found" }); return; }
  res.json({ ok: true });
});

export default router;
