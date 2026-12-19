import { db, usersTable, planOrdersTable } from "@workspace/db";
import { and, eq } from "drizzle-orm";

// Sellable plans. Edit prices and limits here.
export const PLANS = [
  { key: "trial", name: "Trial", price: 99, days: 3, maxNumbers: 1, maxProducts: 5, blurb: "First 3 days, one number" },
  { key: "pro", name: "Pro", price: 999, days: 30, maxNumbers: 5, maxProducts: 500, blurb: "Several numbers, large catalogue" },
] as const;

export async function activatePlan(userId: string, planKey: string) {
  const p = PLANS.find((x) => x.key === planKey);
  if (!p) return;
  const [u] = await db.select().from(usersTable).where(eq(usersTable.clerkUserId, userId));
  if (!u) return;
  // Renewing early extends from the current expiry.
  const from = u.activeUntil && u.activeUntil.getTime() > Date.now() && u.plan === p.name ? u.activeUntil.getTime() : Date.now();
  await db.update(usersTable).set({ plan: p.name, maxNumbers: p.maxNumbers, maxProducts: p.maxProducts, activeUntil: new Date(from + p.days * 86400000), status: "active" }).where(eq(usersTable.clerkUserId, userId));
}

export const pendingPlanOrders = () => db.select().from(planOrdersTable).where(eq(planOrdersTable.status, "pending"));
export const markPaid = (id: number, ref: string) => db.update(planOrdersTable).set({ status: "paid", ref, paidAt: new Date() }).where(and(eq(planOrdersTable.id, id), eq(planOrdersTable.status, "pending")));
