import app from "./app";
import { logger } from "./lib/logger";
import { autoDeliverPending, autoRefreshCoupons } from "./lib/replacements";
import { expireStaleOrders } from "./lib/orders";
import { startPromo } from "./lib/promo";
import { startGmailVerifier } from "./lib/gmailVerify";
import { migrateTenants } from "./lib/tenant";
import { loadAccounts } from "./lib/whatsapp";

const rawPort = process.env["PORT"];

if (!rawPort) {
  throw new Error(
    "PORT environment variable is required but was not provided.",
  );
}

const port = Number(rawPort);

if (Number.isNaN(port) || port <= 0) {
  throw new Error(`Invalid PORT value: "${rawPort}"`);
}

app.listen(port, (err) => {
  if (err) {
    logger.error({ err }, "Error listening on port");
    process.exit(1);
  }

  logger.info({ port }, "Server listening");
  void migrateTenants().then(() => loadAccounts()).catch((err) => logger.error({ err }, "startup load failed"));
  startGmailVerifier();
  startPromo();
  setInterval(() => { autoRefreshCoupons().catch((err) => logger.error({ err }, "auto coupon refresh failed")); }, 10 * 60000);
  setInterval(() => { autoDeliverPending().catch((err) => logger.error({ err }, "auto replacement failed")); }, 60000);
  setInterval(() => { expireStaleOrders().catch((err) => logger.error({ err }, "order expiry failed")); }, 60000);
});
