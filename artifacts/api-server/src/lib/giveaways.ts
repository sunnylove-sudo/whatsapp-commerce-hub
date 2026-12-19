import { db, giveawaysTable, giveawayRedemptionsTable, couponsTable, stockMovementsTable } from "@workspace/db";
import { and, eq, sql } from "drizzle-orm";
import { syncStock } from "./orders";
import { formatCode, LINE } from "./messages";

const last10 = (v: string) => v.replace(/\D/g, "").slice(-10);

// Handles "/redeem CODE". Returns the message to send back.
export async function redeemGiveaway(owner: string, phone: string, name: string | null, codeRaw: string): Promise<string> {
  const code = codeRaw.trim().toUpperCase();
  if (!code) return "ℹ️ Please send the code like this: */redeem YOURCODE*";
  const key = last10(phone);
  return db.transaction(async (tx) => {
    const [g] = await tx.select().from(giveawaysTable).where(and(eq(giveawaysTable.code, code), eq(giveawaysTable.ownerId, owner))).for("update");
    if (!g) return "❌ This giveaway code is not valid. Please check it and try again.";
    if (!g.active) return "⚠️ *Giveaway Ended*\n" + LINE + "\nThis giveaway is no longer running.";
    const mine = await tx.select({ id: giveawayRedemptionsTable.id }).from(giveawayRedemptionsTable).where(and(eq(giveawayRedemptionsTable.giveawayId, g.id), eq(giveawayRedemptionsTable.phone, key)));
    if (mine.length) return "ℹ️ *Already Claimed*\n" + LINE + "\nYou have already redeemed this giveaway. One coupon per person.";
    if (g.redeemed >= g.limit) return ["⚠️ *ALREADY REDEEMED* ⚠️", "", "😔 Sorry! This coupon has *already been redeemed by someone else*.", LINE, "The giveaway limit is complete, so no more coupons are left for this code.", "", "🔔 Don't worry, we run giveaways regularly. Stay connected and be quick next time! 🎁", "", "Thank you for your interest! 💚"].join("\n");
    const [c] = await tx.select().from(couponsTable).where(and(eq(couponsTable.productId, g.productId), eq(couponsTable.status, "available"))).orderBy(couponsTable.id).limit(1).for("update");
    if (!c) return ["⚠️ *ALREADY REDEEMED* ⚠️", "", "😔 Sorry! This coupon has *already been redeemed by someone else*.", LINE, "The giveaway limit is complete, so no more coupons are left for this code.", "", "🔔 Don't worry, we run giveaways regularly. Stay connected and be quick next time! 🎁", "", "Thank you for your interest! 💚"].join("\n");
    await tx.update(couponsTable).set({ status: "sold", soldAt: new Date() }).where(eq(couponsTable.id, c.id));
    await tx.insert(stockMovementsTable).values({ ownerId: owner, productId: g.productId, productName: g.productName, change: -1, reason: "Giveaway " + g.code });
    await syncStock(tx, g.productId);
    await tx.insert(giveawayRedemptionsTable).values({ giveawayId: g.id, phone: key, name, couponId: c.id });
    await tx.update(giveawaysTable).set({ redeemed: sql`${giveawaysTable.redeemed} + 1` }).where(eq(giveawaysTable.id, g.id));
    return [
      "🎉🎉 *CONGRATULATIONS!* 🎉🎉",
      "",
      "Your giveaway has been *successfully redeemed*. 🥳",
      LINE,
      "🎁 *Giveaway:* " + g.code,
      "🏷️ *Product:* " + g.productName,
      LINE,
      "✅ *Your coupon is below*",
      "",
      formatCode(c.code),
      "",
      LINE,
      "📌 Please save this code safely and use it soon.",
      "💬 If you face any problem while using it, just message us here and we will help you.",
      "",
      "Thank you for being with us! 💚",
      "Stay tuned for more giveaways. 🎁",
    ].join("\n");
  });
}

export async function listGiveaways(owner: string) {
  const gs = await db.select().from(giveawaysTable).where(eq(giveawaysTable.ownerId, owner)).orderBy(giveawaysTable.id);
  const ids = new Set(gs.map((g) => g.id));
  const rs = (await db.select().from(giveawayRedemptionsTable)).filter((x) => ids.has(x.giveawayId));
  return gs.reverse().map((g) => ({ ...g, redemptions: rs.filter((r) => r.giveawayId === g.id).map((r) => ({ phone: r.phone, name: r.name, createdAt: r.createdAt })) }));
}
