import { Router, type IRouter } from "express";
import { db, paymentEmailsTable, ordersTable } from "@workspace/db";
import { desc, eq } from "drizzle-orm";
import { ownerOf } from "../lib/tenant";
import { gmailStatus } from "../lib/gmailVerify";

const router: IRouter = Router();

router.get("/payments/emails", async (req, res) => {
  const rows = await db.select({ e: paymentEmailsTable, orderNumber: ordersTable.orderNumber }).from(paymentEmailsTable)
    .leftJoin(ordersTable, eq(ordersTable.id, paymentEmailsTable.orderId)).where(eq(paymentEmailsTable.ownerId, ownerOf(req))).orderBy(desc(paymentEmailsTable.receivedAt)).limit(200);
  const st = gmailStatus(ownerOf(req));
  res.json({
    active: st.active, lastChecked: st.lastOk?.toISOString() ?? null, lastError: st.lastError,
    emails: rows.map(({ e, orderNumber }) => ({ id: e.id, amount: Number(e.amount), utr: e.utr, receivedAt: e.receivedAt.toISOString(), orderNumber: orderNumber ?? null })),
  });
});

export default router;
