import { Router, type IRouter } from "express";
import { db, productsTable, stockMovementsTable, couponsTable, ordersTable } from "@workspace/db";
import { and, desc, eq, sql } from "drizzle-orm";
import { CreateProductBody, UpdateProductBody, AddProductCouponsBody } from "@workspace/api-zod";
import { syncStock } from "../lib/orders";
import { warrantyDaysFor } from "../lib/replacements";
import { ownerOf, userOf } from "../lib/tenant";

const router: IRouter = Router();
type P = typeof productsTable.$inferSelect;
const toProduct = (p: P, soldCount: number) => ({ ...p, price: Number(p.price), resellerPrice: p.resellerPrice === null ? null : Number(p.resellerPrice), soldCount, effectiveWarrantyDays: warrantyDaysFor(p), createdAt: p.createdAt.toISOString() });
async function soldCounts(owner: string) {
  const r = await db.select({ id: couponsTable.productId, n: sql<number>`count(*)::int` }).from(couponsTable).innerJoin(productsTable, eq(productsTable.id, couponsTable.productId)).where(and(eq(productsTable.ownerId, owner), eq(couponsTable.status, "sold"))).groupBy(couponsTable.productId);
  return new Map(r.map((x) => [x.id, x.n]));
}
async function one(owner: string, id: number) {
  const [p] = await db.select().from(productsTable).where(and(eq(productsTable.id, id), eq(productsTable.ownerId, owner)));
  if (!p) return null;
  return toProduct(p, (await soldCounts(owner)).get(id) ?? 0);
}

router.get("/products", async (req, res) => {
  const owner = ownerOf(req);
  const [rows, sold] = await Promise.all([db.select().from(productsTable).where(eq(productsTable.ownerId, owner)).orderBy(desc(productsTable.createdAt)), soldCounts(owner)]);
  res.json(rows.map((p) => toProduct(p, sold.get(p.id) ?? 0)));
});

router.post("/products", async (req, res) => {
  const b = CreateProductBody.parse(req.body);
  const u = userOf(req);
  if (!u.isAdmin) {
    if (u.expired) { res.status(403).json({ error: "Your plan has expired. Contact the admin to renew." }); return; }
    const [c] = await db.select({ n: sql<number>`count(*)::int` }).from(productsTable).where(eq(productsTable.ownerId, u.id));
    if (c.n >= u.maxProducts) { res.status(403).json({ error: "Your plan allows " + u.maxProducts + " products. Contact the admin to upgrade." }); return; }
  }
  const [p] = await db.insert(productsTable).values({ ownerId: u.id, ...b, price: b.price.toFixed(2), resellerPrice: b.resellerPrice == null ? null : b.resellerPrice.toFixed(2), stock: 0 }).returning();
  res.status(201).json(toProduct(p, 0));
});

router.patch("/products/:id", async (req, res) => {
  const b = UpdateProductBody.parse(req.body);
  const { price, resellerPrice, ...rest } = b;
  const id = Number(req.params.id);
  const [p] = await db.update(productsTable).set({ ...rest, ...(price !== undefined ? { price: price.toFixed(2) } : {}), ...(resellerPrice !== undefined ? { resellerPrice: resellerPrice === null ? null : resellerPrice.toFixed(2) } : {}) }).where(and(eq(productsTable.id, id), eq(productsTable.ownerId, ownerOf(req)))).returning();
  if (!p) { res.status(404).json({ error: "Not found" }); return; }
  res.json((await one(ownerOf(req), id)));
});

router.delete("/products/:id", async (req, res) => {
  const id = Number(req.params.id);
  if (!(await one(ownerOf(req), id))) { res.status(404).json({ error: "Not found" }); return; }
  const [held] = await db.select({ n: sql<number>`count(*)::int` }).from(couponsTable).where(and(eq(couponsTable.productId, id), eq(couponsTable.status, "reserved")));
  if (held.n > 0) { res.status(400).json({ error: "This product has coupons reserved for pending orders." }); return; }
  await db.delete(couponsTable).where(and(eq(couponsTable.productId, id), eq(couponsTable.status, "available")));
  await db.delete(productsTable).where(eq(productsTable.id, id));
  res.status(204).end();
});

router.get("/products/:id/coupons", async (req, res) => {
  const id = Number(req.params.id);
  if (!(await one(ownerOf(req), id))) { res.status(404).json({ error: "Not found" }); return; }
  const rows = await db.select({ c: couponsTable, orderNumber: ordersTable.orderNumber }).from(couponsTable)
    .leftJoin(ordersTable, eq(ordersTable.id, couponsTable.orderId)).where(eq(couponsTable.productId, id)).orderBy(desc(couponsTable.id)).limit(500);
  res.json(rows.map(({ c, orderNumber }) => ({ ...c, orderNumber: orderNumber ?? null, soldAt: c.soldAt?.toISOString() ?? null, createdAt: c.createdAt.toISOString() })));
});

router.post("/products/:id/coupons", async (req, res) => {
  const b = AddProductCouponsBody.parse(req.body);
  const id = Number(req.params.id);
  const [p] = await db.select().from(productsTable).where(and(eq(productsTable.id, id), eq(productsTable.ownerId, ownerOf(req))));
  if (!p) { res.status(404).json({ error: "Not found" }); return; }
  const all = b.codes.split(b.codes.includes("|") ? /\n+/ : /[\n,]+/).map((c) => c.trim()).filter(Boolean);
  // One or two codes typed by hand may repeat; bulk pastes (3+) skip duplicates.
  let toAdd = all;
  if (all.length > 2) {
    const existing = new Set((await db.select({ code: couponsTable.code }).from(couponsTable).where(eq(couponsTable.productId, id))).map((r) => r.code));
    toAdd = [...new Set(all)].filter((c) => !existing.has(c));
  }
  const added = await db.transaction(async (tx) => {
    const ins = toAdd.length
      ? await tx.insert(couponsTable).values(toAdd.map((code) => ({ productId: id, code }))).returning({ id: couponsTable.id })
      : [];
    if (ins.length) await tx.insert(stockMovementsTable).values({ ownerId: p.ownerId, productId: id, productName: p.name, change: ins.length, reason: "Coupon codes added" });
    await syncStock(tx, id);
    return ins.length;
  });
  res.json({ added, skipped: all.length - added, product: await one(ownerOf(req), id) });
});

router.delete("/coupons/:id", async (req, res) => {
  const id = Number(req.params.id);
  const [c] = await db.select().from(couponsTable).where(eq(couponsTable.id, id));
  if (!c || !(await one(ownerOf(req), c.productId))) { res.status(404).json({ error: "Not found" }); return; }
  if (c.status !== "available") { res.status(400).json({ error: "Only unsold coupons can be deleted." }); return; }
  await db.delete(couponsTable).where(eq(couponsTable.id, id));
  const [p] = await db.select().from(productsTable).where(eq(productsTable.id, c.productId));
  if (p) await db.insert(stockMovementsTable).values({ ownerId: p.ownerId, productId: p.id, productName: p.name, change: -1, reason: "Coupon code removed" });
  await syncStock(db, c.productId);
  res.status(204).end();
});

router.get("/stock-movements", async (req, res) => {
  const rows = await db.select().from(stockMovementsTable).where(eq(stockMovementsTable.ownerId, ownerOf(req))).orderBy(desc(stockMovementsTable.createdAt)).limit(50);
  res.json(rows.map((r) => ({ ...r, createdAt: r.createdAt.toISOString() })));
});

export default router;
