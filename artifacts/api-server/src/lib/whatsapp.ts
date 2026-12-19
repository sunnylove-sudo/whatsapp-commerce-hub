import QRCode from "qrcode";
import makeWASocket, { Browsers, DisconnectReason, fetchLatestBaileysVersion, type WASocket } from "@whiskeysockets/baileys";
import { db, messagesTable, customersTable, waAccountsTable } from "@workspace/db";
import { and, eq } from "drizzle-orm";
import { logger } from "./logger";
import { useDbAuthState, hasSavedLogin, clearSavedLogin } from "./waAuthState";

export type WaState = "disconnected" | "connecting" | "qr" | "connected";
export type WaRole = "customer" | "reseller" | "promo";
const normRole = (r: string): WaRole => (r === "reseller" || r === "promo" ? r : "customer");

type Status = { state: WaState; mode: "simulator" | "live"; qr: string | null; phone: string | null; message: string | null };
type Promo = { on: boolean; groupJid: string | null; groupName: string | null; audience: "customer" | "reseller" };
type Acct = { id: number; ownerId: string; label: string; role: WaRole; replyOn: boolean; promo: Promo; sock: WASocket | null; starting: boolean; want: boolean; status: Status };
const accounts = new Map<number, Acct>();
const idleStatus = (): Status => ({ state: "disconnected", mode: "live", qr: null, phone: null, message: "Not connected. Click Connect and scan the QR code with WhatsApp." });

type Handler = (phone: string, name: string | null, text: string, opts?: { simulated?: boolean; role?: "customer" | "reseller"; accountId?: number; ownerId?: string }) => Promise<void>;
let handler: Handler | null = null;
export const setIncomingHandler = (h: Handler) => { handler = h; };

// Which number a customer last wrote to, so replies leave from the same number.
const jidByPhone = new Map<string, { jid: string; acc: number }>();
const jkey = (owner: string, phone: string) => owner + "|" + phone;

const view = (a: Acct) => ({ id: a.id, label: a.label, role: a.role, replyOn: a.replyOn, promoOn: a.promo.on, promoGroupJid: a.promo.groupJid, promoGroupName: a.promo.groupName, promoAudience: a.promo.audience, ...a.status });
export const listAccounts = (owner: string) => [...accounts.values()].filter((a) => a.ownerId === owner).sort((x, y) => x.id - y.id).map(view);
const byConnected = (list: Acct[]) => list.sort((x, y) => Number(y.status.state === "connected") - Number(x.status.state === "connected") || x.id - y.id)[0];
const isSales = (a: Acct) => a.role !== "promo";
// The connected number answering a given audience (falls back to any selling number).
const mine = (owner: string) => [...accounts.values()].filter((a) => a.ownerId === owner);
const salesAcct = (owner: string, audience: "customer" | "reseller" = "customer") =>
  byConnected(mine(owner).filter((a) => a.role === audience)) ?? byConnected(mine(owner).filter(isSales));
export const salesPhone = (owner: string, audience: "customer" | "reseller") => {
  const a = salesAcct(owner, audience);
  return a?.status.state === "connected" ? a.status.phone : null;
};
// Status of the main customer number (kept for the original single-number endpoint).
export const getStatus = (owner: string) => ({ ...(salesAcct(owner, "customer")?.status ?? idleStatus()) });
export const postingTargets = (owner: string) => mine(owner).filter((a) => a.promo.on && a.promo.groupJid && a.sock && a.status.state === "connected");
export const anyPostingNumber = (owner: string) => mine(owner).some((a) => a.promo.on && a.promo.groupJid);

export const ownersWithPosting = () => [...new Set([...accounts.values()].filter((a) => a.promo.on && a.promo.groupJid && a.sock && a.status.state === "connected").map((a) => a.ownerId))];

const chains = new Map<string, Promise<void>>();
const replaced = new Map<number, number>();
const openedAt = new Map<number, number>();

// WhatsApp refuses (code 405) clients that report an old WhatsApp Web version, and the list bundled with Baileys goes stale.
// So the newest of: WhatsApp Web itself, Baileys' list, and a known-good floor is used.
const FLOOR = 1056665813;
let verCache: { v: [number, number, number]; at: number } | null = null;
async function waVersion(): Promise<[number, number, number]> {
  if (verCache && Date.now() - verCache.at < 3600000) return verCache.v;
  let rev = FLOOR;
  let source = "built-in";
  try {
    const r = await fetch("https://web.whatsapp.com/sw.js", { headers: { "user-agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36" }, signal: AbortSignal.timeout(8000) });
    const t = await r.text();
    const m = t.match(/client_revision\\?"?\s*[:=]\s*(\d{7,})/) ?? t.match(/"client_revision":\s*(\d{7,})/);
    if (m && Number(m[1]) > rev) { rev = Number(m[1]); source = "whatsapp-web"; }
  } catch (err) { logger.warn({ err: String(err) }, "could not read WhatsApp Web version"); }
  try {
    const { version } = await fetchLatestBaileysVersion();
    if (version[2] > rev) { rev = version[2]; source = "baileys"; }
  } catch { /* ignore */ }
  logger.info({ rev, source }, "WhatsApp client version chosen");
  verCache = { v: [2, 3000, rev], at: Date.now() };
  return verCache.v;
}

// If WhatsApp keeps refusing (405) from this server, each retry presents a different browser identity.
const BROWSERS: [string, string, string][] = [Browsers.ubuntu("Chrome"), Browsers.macOS("Chrome"), Browsers.windows("Chrome"), Browsers.macOS("Safari")] as [string, string, string][];
const fail405 = new Map<number, number>();
const fails = new Map<number, number>();

async function start(a: Acct) {
  if (a.starting || a.sock || !a.want) return;
  a.starting = true;
  const status = a.status;
  status.state = "connecting";
  status.qr = null;
  status.message = "Starting WhatsApp connection...";
  try {
    const { state, saveCreds } = await useDbAuthState(a.id);
    const version = await waVersion();
    const s = makeWASocket({ version, auth: state, printQRInTerminal: false, markOnlineOnConnect: false, syncFullHistory: false, connectTimeoutMs: 30000, keepAliveIntervalMs: 25000, logger: logger.child({ mod: "baileys" }, { level: "silent" }) as never, browser: BROWSERS[(fail405.get(a.id) ?? 0) % BROWSERS.length] });
    logger.info({ account: a.id, version, browser: BROWSERS[(fail405.get(a.id) ?? 0) % BROWSERS.length] }, "WhatsApp connecting");
    a.sock = s;
    s.ev.on("creds.update", saveCreds);
    s.ev.on("connection.update", async (u) => {
      const code = (u.lastDisconnect?.error as { output?: { statusCode?: number } } | undefined)?.output?.statusCode;
      if (u.connection) logger.info({ account: a.id, connection: u.connection, code }, "WhatsApp connection update");
      if (u.qr) {
        fails.set(a.id, 0); fail405.set(a.id, 0);
        status.state = "qr";
        status.qr = await QRCode.toDataURL(u.qr, { margin: 1, width: 320 });
        status.message = "Open WhatsApp > Linked devices > Link a device, then scan this code.";
      }
      if (u.connection === "open") {
        fails.set(a.id, 0); fail405.set(a.id, 0);
        status.state = "connected";
        status.qr = null;
        status.phone = (s.user?.id ?? "").split(":")[0].split("@")[0] || null;
        status.message = "Connected.";
        openedAt.set(a.id, Date.now());
      }
      if (u.connection === "close") {
        if (a.sock !== s) return;
        a.sock = null;
        status.qr = null;
        if (code === DisconnectReason.loggedOut) {
          await clearSavedLogin(a.id);
          status.state = "disconnected";
          status.phone = null;
          status.message = "Logged out from WhatsApp. Click Connect to link again.";
        } else if (a.want) {
          if (code === 405) { verCache = null; fail405.set(a.id, (fail405.get(a.id) ?? 0) + 1); } // refetch the WhatsApp Web version on the next try
          // Code 440 means this same login is open somewhere else (another server or a second copy). Retrying fast makes both fight, so wait longer each time.
          const quick = Date.now() - (openedAt.get(a.id) ?? 0) < 60000;
          const n = code === 440 ? (quick || !openedAt.has(a.id) ? (replaced.get(a.id) ?? 0) + 1 : 1) : 0;
          replaced.set(a.id, n);
          const f = n ? 0 : (fails.get(a.id) ?? 0) + 1;
          fails.set(a.id, f);
          // Repeated failures back off (2s, 4s ... up to 60s) and say why, instead of looping silently on "connecting".
          const wait = n ? Math.min(10000 * 2 ** (n - 1), 300000) : Math.min(2000 * 2 ** Math.min(f - 1, 5), 60000);
          status.state = "connecting";
          status.message = n ? "This WhatsApp login is also open on another server or copy of the app. Retrying in " + Math.round(wait / 1000) + "s. Keep only one running copy (Reserved VM) or link the number again."
            : f >= 3 ? "WhatsApp is not accepting the connection yet (code " + (code ?? "?") + "). Retrying in " + Math.round(wait / 1000) + "s..." : "Reconnecting...";
          openedAt.delete(a.id);
          setTimeout(() => { void start(a); }, wait);
        } else {
          status.state = "disconnected";
          status.phone = null;
        }
      }
    });
    s.ev.on("messages.upsert", async ({ messages, type }) => {
      logger.info({ account: a.id, type, count: messages.length }, "WhatsApp messages received");
      if (type !== "notify" && type !== "append") return;
      if (a.role === "promo" || !a.replyOn) return; // posting-only or muted numbers never reply
      // Different customers are served in parallel; one customer's messages stay in order.
      for (const m of messages) {
        if (m.key.fromMe || !m.message) continue;
        if (type === "append" && Date.now() / 1000 - Number(m.messageTimestamp ?? 0) > 600) continue;
        const jid = m.key.remoteJid ?? "";
        if (!jid || jid.endsWith("@g.us") || jid === "status@broadcast") continue;
        const alt = (m.key as { remoteJidAlt?: string }).remoteJidAlt;
        const phoneJid = alt && alt.endsWith("@s.whatsapp.net") ? alt : jid;
        const phone = phoneJid.split("@")[0];
        const ck = jkey(a.ownerId, phone);
        const prev = chains.get(ck) ?? Promise.resolve();
        const next = prev.then(async () => {
          try {
            let msg = m.message as Record<string, any>;
            for (let i = 0; i < 4; i++) {
              const inner = msg.ephemeralMessage?.message ?? msg.viewOnceMessage?.message ?? msg.viewOnceMessageV2?.message ?? msg.documentWithCaptionMessage?.message;
              if (!inner) break;
              msg = inner;
            }
            let text: string = msg.conversation ?? msg.extendedTextMessage?.text ?? msg.imageMessage?.caption ?? msg.videoMessage?.caption ?? msg.documentMessage?.caption ?? msg.buttonsResponseMessage?.selectedDisplayText ?? msg.listResponseMessage?.title ?? msg.templateButtonReplyMessage?.selectedDisplayText ?? (msg.imageMessage ? "[Payment screenshot]" : "");
            // Voice notes, stickers, etc. still get a reply (the welcome message) instead of silence.
            if (!text.trim()) text = "hi";
            jidByPhone.set(jkey(a.ownerId, phone), { jid, acc: a.id });
            await handler?.(phone, m.pushName ?? null, text, { role: a.role as "customer" | "reseller", accountId: a.id, ownerId: a.ownerId });
          } catch (err) {
            logger.error({ err }, "failed to handle incoming WhatsApp message");
            try { await sendMessage(phone, "⚠️ Sorry, something went wrong on our side. Please send your message again in a moment 🙏", { accountId: a.id, ownerId: a.ownerId }); } catch { /* ignore */ }
          }
        });
        chains.set(ck, next);
        void next.finally(() => { if (chains.get(ck) === next) chains.delete(ck); });
      }
    });
  } catch (err) {
    logger.error({ err, account: a.id }, "WhatsApp start failed");
    a.sock = null;
    status.state = "disconnected";
    status.message = "Could not start WhatsApp connection. Try again.";
  } finally {
    a.starting = false;
  }
}

const must = (id: number, owner: string) => { const a = accounts.get(id); if (!a || a.ownerId !== owner) throw new Error("Number not found"); return a; };
export function connectAccount(owner: string, id: number) { const a = must(id, owner); a.want = true; void start(a); return view(a); }
export async function disconnectAccount(owner: string, id: number) {
  const a = must(id, owner);
  a.want = false;
  const s = a.sock;
  a.sock = null;
  try { await s?.logout(); } catch { s?.end(undefined); }
  await clearSavedLogin(id);
  Object.assign(a.status, idleStatus(), { message: "Disconnected." });
  return view(a);
}
export async function addAccount(owner: string, label: string, role: WaRole) {
  const [r] = await db.insert(waAccountsTable).values({ ownerId: owner, label, role }).returning();
  const a: Acct = { id: r.id, ownerId: owner, label: r.label, role: normRole(r.role), replyOn: true, promo: { on: false, groupJid: null, groupName: null, audience: "customer" }, sock: null, starting: false, want: false, status: idleStatus() };
  accounts.set(a.id, a);
  return view(a);
}
export async function updateAccount(owner: string, id: number, patch: { label?: string; role?: WaRole; replyOn?: boolean; promoOn?: boolean; promoGroupJid?: string | null; promoGroupName?: string | null; promoAudience?: "customer" | "reseller" }) {
  const a = must(id, owner);
  if (patch.promoOn && !(patch.promoGroupJid ?? a.promo.groupJid)) throw new Error("Choose a group for this number first.");
  await db.update(waAccountsTable).set(patch).where(eq(waAccountsTable.id, id));
  if (patch.label) a.label = patch.label;
  if (patch.role) a.role = patch.role;
  if (patch.replyOn !== undefined) a.replyOn = patch.replyOn;
  if (patch.promoOn !== undefined) a.promo.on = patch.promoOn;
  if (patch.promoGroupJid !== undefined) { a.promo.groupJid = patch.promoGroupJid; a.promo.groupName = patch.promoGroupName ?? null; if (!patch.promoGroupJid) a.promo.on = false; }
  if (patch.promoAudience) a.promo.audience = patch.promoAudience;
  return view(a);
}
export async function removeAccount(owner: string, id: number) {
  if (mine(owner).length <= 1) throw new Error("Keep at least one number.");
  await disconnectAccount(owner, id);
  await db.delete(waAccountsTable).where(eq(waAccountsTable.id, id));
  accounts.delete(id);
}

// Load numbers from the database and resume every previously linked session after a restart.
export async function loadAccounts() {
  const rows = await db.select().from(waAccountsTable);
  for (const r of rows) {
    const a: Acct = { id: r.id, ownerId: r.ownerId, label: r.label, role: normRole(r.role), replyOn: r.replyOn, promo: { on: r.promoOn, groupJid: r.promoGroupJid, groupName: r.promoGroupName, audience: r.promoAudience === "reseller" ? "reseller" : "customer" }, sock: null, starting: false, want: false, status: idleStatus() };
    accounts.set(a.id, a);
    if (await hasSavedLogin(a.id)) { a.want = true; void start(a); await new Promise((r) => setTimeout(r, 3000)); } // linked numbers start one after another
  }
}

export async function logMessage(owner: string, phone: string, direction: "in" | "out", body: string) {
  const [row] = await db.insert(messagesTable).values({ ownerId: owner, phone, direction, body }).returning();
  return row;
}

export async function sendMessage(phone: string, body: string, opts: { image?: string; simulated?: boolean; accountId?: number | null; ownerId: string }) {
  const owner = opts.ownerId;
  const rowP = logMessage(owner, phone, "out", opts.image ? body + "\n[Payment QR image attached]" : body);
  let simulated = opts.simulated;
  if (simulated === undefined) {
    const [c] = await db.select({ s: customersTable.simulated }).from(customersTable).where(and(eq(customersTable.phone, phone), eq(customersTable.ownerId, owner)));
    simulated = c?.s ?? false;
  }
  const known = jidByPhone.get(jkey(owner, phone));
  const ra = opts.accountId ? accounts.get(opts.accountId) : undefined;
  const prev = ra && ra.ownerId !== owner ? undefined : opts.accountId ? ra : known ? accounts.get(known.acc) : undefined;
  // A message must leave from the number the customer is talking to. If that number is offline, do not borrow another number.
  const strict = !!opts.accountId;
  const a = strict ? (prev && prev.sock && prev.status.state === "connected" ? prev : undefined) : prev && isSales(prev) && prev.sock && prev.status.state === "connected" ? prev : salesAcct(owner, "customer");
  if (!simulated && !a && strict) logger.error({ phone, account: opts.accountId }, "WhatsApp send skipped: the number this chat belongs to is not connected");
  if (!simulated && a?.sock && a.status.state === "connected") {
    const jid = (!opts.accountId || known?.acc === opts.accountId ? known?.jid : undefined) ?? phone + "@s.whatsapp.net";
    try {
      const m = opts.image?.match(/^data:image\/[a-z+]+;base64,(.+)$/);
      if (m) await a.sock.sendMessage(jid, { image: Buffer.from(m[1], "base64"), caption: body });
      else await a.sock.sendMessage(jid, { text: body });
      logger.info({ phone, from: a.id }, "WhatsApp message sent");
    } catch (err) { logger.error({ err, phone }, "WhatsApp send failed"); }
  }
  void rowP.catch((err) => logger.error({ err }, "message log failed"));
  return undefined as unknown as Awaited<typeof rowP>;
}

export async function listAdminGroups(owner: string, accountId: number) {
  const a = must(accountId, owner);
  if (!a?.sock || a.status.state !== "connected") throw new Error("That WhatsApp number is not connected");
  const sock = a.sock;
  const me = (sock.user?.id ?? "").split(":")[0].split("@")[0];
  const meLid = ((sock.user as { lid?: string } | undefined)?.lid ?? "").split(":")[0].split("@")[0];
  const all = await sock.groupFetchAllParticipating();
  return Object.values(all).map((g) => {
    const mine = g.participants.find((p) => [p.id, (p as { phoneNumber?: string }).phoneNumber, (p as { lid?: string }).lid].some((x) => x && [me, meLid].filter(Boolean).includes(x.split(":")[0].split("@")[0])));
    return { jid: g.id, name: g.subject, isAdmin: !!mine?.admin, isCommunity: !!(g as { isCommunity?: boolean }).isCommunity, isAnnounce: !!g.announce };
  }).sort((x, y) => Number(y.isAdmin) - Number(x.isAdmin) || x.name.localeCompare(y.name));
}

// Posts from a specific linked number.
export async function sendToGroup(owner: string, accountId: number, jid: string, text: string, image?: string) {
  const a = must(accountId, owner);
  if (!a.sock || a.status.state !== "connected") throw new Error(a.label + " is not connected");
  const m = image?.match(/^data:image\/[a-z+]+;base64,(.+)$/);
  if (m) await a.sock.sendMessage(jid, { image: Buffer.from(m[1], "base64"), caption: text });
  else await a.sock.sendMessage(jid, { text });
  await logMessage(owner, jid.split("@")[0], "out", "[Community post from " + a.label + "]\n" + text + (m ? "\n[Image attached]" : ""));
}
