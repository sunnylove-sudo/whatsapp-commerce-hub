import { Router, type IRouter } from "express";
import healthRouter from "./health";
import productsRouter from "./products";
import ordersRouter from "./orders";
import dashboardRouter from "./dashboard";
import whatsappRouter, { paymentsRouter } from "./whatsapp";
import paymentEmailsRouter from "./paymentEmails";
import promoRouter from "./promo";
import replacementsRouter from "./replacements";
import giveawaysRouter from "./giveaways";
import accountRouter, { gmailCallbackRouter } from "./account";
import { requireOwner } from "../middlewares/requireOwner";

const router: IRouter = Router();

router.use(healthRouter);
router.use(paymentsRouter);
router.use(gmailCallbackRouter);
router.use(requireOwner);
router.use(accountRouter);
router.use(productsRouter);
router.use(ordersRouter);
router.use(dashboardRouter);
router.use(whatsappRouter);
router.use(paymentEmailsRouter);
router.use(promoRouter);
router.use(replacementsRouter);
router.use(giveawaysRouter);

export default router;
