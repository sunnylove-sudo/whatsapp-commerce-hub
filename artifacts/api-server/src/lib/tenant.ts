import type { Request } from "express";
import { clerkClient } from "@clerk/express";
import { db, usersTable, settingsTable } from "@workspace/db";
import { eq, sql } from "drizzle-orm";
import { logger } from "./logger";

export const ADMIN_EMAIL = (process.env.ADMIN_EMAIL || "sanigupta00913@gmail.com").toLowerCase();
export type AppUser = typeof usersTable.$inferSelect & { id: string; isAdmin: boolean; expired: boolean };
export const ownerOf = (req: Request) => (req as Request & { user: AppUser }).user.id;
export const userOf = (req: Request) => (req as Request & { user: AppUser }).user;

const decorate = (u: typeof usersTable.$inferSelect): AppUser => ({ ...u, id: u.clerkUserId, isAdmin: u.email.toLowerCase() === ADMIN_EMAIL, expired: !!u.activeUntil && u.activeUntil.getTime() < Date.now() });

export async function getUser(clerkUserId: string): Promise<AppUser | null> {
  const [u] = await db.select().from(usersTable).where(eq(usersTable.clerkUserId, clerkUserId));
  return u ? decorate(u) : null;
}

// Creates the account row on first sign-in (name and email come from Clerk).
export async function ensureUser(clerkUserId: string): Promise<AppUser> {
  const cur = await getUser(clerkUserId);
  if (cur && cur.email) return cur;
  let email = "", name: string | null = null;
  try {
    const cu = await clerkClient.users.getUser(clerkUserId);
    email = (cu.emailAddresses.find((e) => e.id === cu.primaryEmailAddressId) ?? cu.emailAddresses[0])?.emailAddress ?? "";
    name = [cu.firstName, cu.lastName].filter(Boolean).join(" ") || null;
  } catch (err) { logger.warn({ err: String(err) }, "could not read Clerk user"); }
  const isAdmin = email.toLowerCase() === ADMIN_EMAIL;
  await db.insert(usersTable).values({ clerkUserId, email, name, ...(isAdmin ? { plan: "Admin", maxNumbers: 1000, maxProducts: 100000 } : { plan: "No plan", activeUntil: new Date() }) })
    .onConflictDoUpdate({ target: usersTable.clerkUserId, set: { email, name } });
  return (await getUser(clerkUserId))!;
}

export async function ownerSettings(ownerId: string) {
  let [s] = await db.select().from(settingsTable).where(eq(settingsTable.ownerId, ownerId));
  if (!s) {
    await db.execute(sql`insert into settings (id, owner_id) select coalesce(max(id), 0) + 1, ${ownerId} from settings on conflict do nothing`);
    [s] = await db.select().from(settingsTable).where(eq(settingsTable.ownerId, ownerId));
  }
  return s;
}

const TABLES = ["products", "customers", "orders", "stock_movements", "whatsapp_messages", "payment_emails", "promo_posts", "wa_accounts", "replacements", "giveaways"];
// Everything created before multi-user support belongs to the original owner account.
export async function migrateTenants() {
  await db.execute(sql`update settings set owner_id = owner_user_id where owner_id = '' and owner_user_id is not null`);
  const r = await db.execute(sql`select owner_id from settings where id = 1`);
  const owner = (r.rows[0] as { owner_id?: string } | undefined)?.owner_id;
  if (!owner) return;
  for (const t of TABLES) await db.execute(sql`update ${sql.identifier(t)} set owner_id = ${owner} where owner_id = ''`);
  logger.info({ owner }, "existing data assigned to original owner");
}
