import { Router, type IRouter } from "express";
import { listAdminGroups } from "../lib/whatsapp";
import { ownerOf } from "../lib/tenant";
import { getPromoOverview, sendPromoNow, sendCustomPost } from "../lib/promo";

const router: IRouter = Router();

router.get("/promo/groups", async (req, res) => {
  try { res.json(await listAdminGroups(ownerOf(req), Number(req.query.account))); } catch (e) { res.status(409).json({ error: (e as Error).message }); }
});

router.get("/promo/overview", async (req, res) => { res.json(await getPromoOverview(ownerOf(req))); });

router.post("/promo/send-now", async (req, res) => {
  const id = Number(req.body?.productId);
  const acc = Number(req.body?.accountId);
  try { res.json({ ok: true, product: await sendPromoNow(ownerOf(req), Number.isInteger(id) && id > 0 ? id : undefined, Number.isInteger(acc) && acc > 0 ? acc : undefined) }); }
  catch (e) { res.status(409).json({ error: (e as Error).message }); }
});

router.post("/promo/custom", async (req, res) => {
  const b = req.body ?? {};
  const ids = Array.isArray(b.accountIds) ? b.accountIds.map(Number).filter((n: number) => Number.isInteger(n)) : [];
  const image = typeof b.image === "string" && b.image.startsWith("data:image/") ? b.image : undefined;
  try { res.json({ ok: true, ...(await sendCustomPost(ownerOf(req), typeof b.text === "string" ? b.text : "", image, ids)) }); }
  catch (e) { res.status(409).json({ error: (e as Error).message }); }
});

export default router;
