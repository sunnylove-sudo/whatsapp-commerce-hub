import { Router, type IRouter } from "express";
import { db, ordersTable, customersTable } from "@workspace/db";
import { and, desc, eq, sql } from "drizzle-orm";
import { UpdateOrderStatusBody } from "@workspace/api-zod";
import { ownerOf } from "../lib/tenant";
import { approvePayment, rejectPayment, releaseOrder, serializeOrders } from "../lib/orders";

const router: IRouter = Router();
async function mineOrder(req: import("express").Request) {
  const [o] = await db.select({ id: ordersTable.id }).from(ordersTable).where(and(eq(ordersTable.id, Number(req.params.id)), eq(ordersTable.ownerId, ownerOf(req))));
  return !!o;
}

router.get("/orders", async (req, res) => {
  const status = typeof req.query.status === "string" && req.query.status ? req.query.status : null;
  const own = eq(ordersTable.ownerId, ownerOf(req));
  const rows = await db.select().from(ordersTable).where(status ? and(own, eq(ordersTable.status, status)) : own).orderBy(desc(ordersTable.createdAt)).limit(200);
  res.json(await serializeOrders(rows));
});

router.get("/orders/:id", async (req, res) => {
  const [o] = await db.select().from(ordersTable).where(and(eq(ordersTable.id, Number(req.params.id)), eq(ordersTable.ownerId, ownerOf(req))));
  if (!o) { res.status(404).json({ error: "Not found" }); return; }
  res.json((await serializeOrders([o]))[0]);
});

router.patch("/orders/:id", async (req, res) => {
  const b = UpdateOrderStatusBody.parse(req.body);
  const id = Number(req.params.id);
  const [cur] = await db.select().from(ordersTable).where(and(eq(ordersTable.id, id), eq(ordersTable.ownerId, ownerOf(req))));
  if (!cur) { res.status(404).json({ error: "Not found" }); return; }
  if (cur.paymentStatus !== "paid" && b.status !== "pending" && b.status !== "cancelled") { res.status(400).json({ error: "Approve the payment first." }); return; }
  if (b.status === "cancelled" && cur.paymentStatus !== "paid") await releaseOrder(id, "Released: " + cur.orderNumber + " cancelled");
  const [o] = await db.update(ordersTable).set({ status: b.status }).where(eq(ordersTable.id, id)).returning();
  res.json((await serializeOrders([o]))[0]);
});

router.post("/orders/:id/approve-payment", async (req, res) => {
  if (!(await mineOrder(req))) { res.status(404).json({ error: "Not found" }); return; }
  const r = await approvePayment(Number(req.params.id));
  if ("error" in r) { res.status(400).json({ error: r.error }); return; }
  res.json(r.order);
});

router.post("/orders/:id/reject-payment", async (req, res) => {
  if (!(await mineOrder(req))) { res.status(404).json({ error: "Not found" }); return; }
  const r = await rejectPayment(Number(req.params.id));
  if ("error" in r) { res.status(400).json({ error: r.error }); return; }
  res.json(r.order);
});

router.get("/customers", async (req, res) => {
  const rows = await db.select({
    id: customersTable.id, phone: customersTable.phone, name: customersTable.name, createdAt: customersTable.createdAt,
    orderCount: sql<number>`count(${ordersTable.id})::int`,
    totalSpent: sql<string>`coalesce(sum(case when ${ordersTable.paymentStatus} = 'paid' then ${ordersTable.total} else 0 end), 0)`,
    lastOrderAt: sql<Date | null>`max(${ordersTable.createdAt})`,
  }).from(customersTable).leftJoin(ordersTable, and(eq(ordersTable.customerPhone, customersTable.phone), eq(ordersTable.ownerId, customersTable.ownerId))).where(eq(customersTable.ownerId, ownerOf(req)))
    .groupBy(customersTable.id).orderBy(desc(customersTable.createdAt));
  res.json(rows.map((r) => ({ ...r, totalSpent: Number(r.totalSpent), createdAt: r.createdAt.toISOString(), lastOrderAt: r.lastOrderAt ? new Date(r.lastOrderAt).toISOString() : null })));
});

export default router;
