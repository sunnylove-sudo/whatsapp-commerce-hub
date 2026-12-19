import { Router, type IRouter } from "express";
import { db, giveawaysTable, giveawayRedemptionsTable, productsTable } from "@workspace/db";
import { and, eq } from "drizzle-orm";
import { ownerOf } from "../lib/tenant";
import { listGiveaways } from "../lib/giveaways";

const router: IRouter = Router();
router.get("/giveaways", async (req, res) => { res.json(await listGiveaways(ownerOf(req))); });
router.post("/giveaways", async (req, res) => {
  const code = typeof req.body?.code === "string" ? req.body.code.trim().toUpperCase().replace(/\s+/g, "") : "";
  const productId = Number(req.body?.productId);
  const limit = Number(req.body?.limit);
  if (!/^[A-Z0-9_-]{3,30}$/.test(code)) { res.status(400).json({ error: "Code must be 3-30 letters or numbers." }); return; }
  if (!Number.isInteger(limit) || limit < 1 || limit > 100000) { res.status(400).json({ error: "Enter a valid user limit." }); return; }
  const [p] = await db.select().from(productsTable).where(and(eq(productsTable.id, productId), eq(productsTable.ownerId, ownerOf(req))));
  if (!p) { res.status(400).json({ error: "Select a product." }); return; }
  const [dup] = await db.select({ id: giveawaysTable.id }).from(giveawaysTable).where(and(eq(giveawaysTable.code, code), eq(giveawaysTable.ownerId, ownerOf(req))));
  if (dup) { res.status(409).json({ error: "This code already exists." }); return; }
  const [g] = await db.insert(giveawaysTable).values({ ownerId: ownerOf(req), code, productId: p.id, productName: p.name, limit }).returning();
  res.json(g);
});
router.patch("/giveaways/:id", async (req, res) => {
  await db.update(giveawaysTable).set({ active: !!req.body?.active }).where(and(eq(giveawaysTable.id, Number(req.params.id)), eq(giveawaysTable.ownerId, ownerOf(req))));
  res.json({ ok: true });
});
router.delete("/giveaways/:id", async (req, res) => {
  const id = Number(req.params.id);
  const [mine] = await db.select({ id: giveawaysTable.id }).from(giveawaysTable).where(and(eq(giveawaysTable.id, id), eq(giveawaysTable.ownerId, ownerOf(req))));
  if (!mine) { res.status(404).json({ error: "Not found" }); return; }
  await db.delete(giveawayRedemptionsTable).where(eq(giveawayRedemptionsTable.giveawayId, id));
  await db.delete(giveawaysTable).where(eq(giveawaysTable.id, id));
  res.json({ ok: true });
});
export default router;
