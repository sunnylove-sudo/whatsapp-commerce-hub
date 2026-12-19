// YouPI PG (self-hosted UPI gateway) client. Configured by env vars:
//   YOUPI_API_URL         base URL of the gateway, e.g. https://pay.example.com
//   YOUPI_WEBHOOK_SECRET  merchant webhook secret (also sent as X-Merchant-Key)
//   YOUPI_MERCHANT_ID     optional, only when not using the gateway's default merchant
export interface PaymentLink {
  link: string;
  ref: string;
}

const apiUrl = () => (process.env.YOUPI_API_URL ?? "").replace(/\/+$/, "");
export const webhookSecret = () => process.env.YOUPI_WEBHOOK_SECRET ?? "";

export function isPaymentConfigured(): boolean {
  return !!apiUrl() && !!webhookSecret();
}

export async function createPaymentLink(order: { orderNumber: string; total: number; customerPhone: string }): Promise<PaymentLink | null> {
  if (!isPaymentConfigured()) return null;
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    "Idempotency-Key": order.orderNumber,
    "X-Merchant-Key": webhookSecret(),
  };
  if (process.env.YOUPI_MERCHANT_ID) headers["X-Merchant-Id"] = process.env.YOUPI_MERCHANT_ID;
  const r = await fetch(apiUrl() + "/api/v1/payments", {
    method: "POST",
    headers,
    signal: AbortSignal.timeout(15000),
    body: JSON.stringify({
      orderId: order.orderNumber,
      amount: order.total.toFixed(2),
      currency: "INR",
      customer: { phoneNumber: order.customerPhone.slice(-10) },
      description: "Order " + order.orderNumber,
    }),
  });
  if (!r.ok) throw new Error("Payment gateway returned " + r.status);
  const d = (await r.json()) as { paymentId?: string; checkoutUrl?: string };
  if (!d.paymentId || !d.checkoutUrl) throw new Error("Payment gateway response missing checkoutUrl");
  return { link: d.checkoutUrl, ref: d.paymentId };
}
