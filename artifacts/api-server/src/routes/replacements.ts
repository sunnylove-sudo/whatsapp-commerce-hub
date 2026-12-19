import { Router, type IRouter } from "express";
import { db, ordersTable } from "@workspace/db";
import { and, eq } from "drizzle-orm";
import { ownerOf } from "../lib/tenant";
import { listReplacements, deliverPending, rejectPending } from "../lib/replacements";

const router: IRouter = Router();
router.get("/replacements", async (req, res) => { res.json(await listReplacements(ownerOf(req))); });
router.post("/replacements/:id/deliver", async (req, res) => {
  try { await deliverPending(ownerOf(req), Number(req.params.id)); res.json({ ok: true }); } catch (e) { res.status(409).json({ error: (e as Error).message }); }
});
router.post("/replacements/:id/reject", async (req, res) => { await rejectPending(Number(req.params.id), ownerOf(req)); res.json({ ok: true }); });
router.get("/orders/:id/replacement-phone", async (req, res) => {
  const [o] = await db.select({ p: ordersTable.replacementPhone }).from(ordersTable).where(and(eq(ordersTable.id, Number(req.params.id)), eq(ordersTable.ownerId, ownerOf(req))));
  if (!o) { res.status(404).json({ error: "Not found" }); return; }
  res.json({ phone: o.p });
});
router.put("/orders/:id/replacement-phone", async (req, res) => {
  const raw = typeof req.body?.phone === "string" ? req.body.phone.replace(/\D/g, "") : "";
  if (raw && (raw.length < 10 || raw.length > 15)) { res.status(400).json({ error: "Enter a full number with country code, e.g. 919876543210" }); return; }
  await db.update(ordersTable).set({ replacementPhone: raw || null }).where(and(eq(ordersTable.id, Number(req.params.id)), eq(ordersTable.ownerId, ownerOf(req))));
  res.json({ phone: raw || null });
});
export default router;
