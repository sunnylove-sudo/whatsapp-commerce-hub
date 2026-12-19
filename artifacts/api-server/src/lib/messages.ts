// All customer-facing WhatsApp text lives here so the tone stays consistent.
export const LINE = "━━━━━━━━━━━━━━━";

export const money = (cur: string, n: number) => cur + n.toFixed(2).replace(/\.00$/, "");

const ORDER_STATUS: Record<string, string> = {
  pending: "⏳ Pending",
  confirmed: "✅ Confirmed",
  packed: "📦 Packed",
  shipped: "🚚 Shipped",
  delivered: "🎉 Delivered",
  cancelled: "❌ Cancelled",
};
const PAY_STATUS: Record<string, string> = {
  unpaid: "⏳ Awaiting payment",
  submitted: "🔎 Verifying payment",
  paid: "✅ Paid",
  failed: "❌ Payment failed",
};
export const orderStatusLabel = (s: string) => ORDER_STATUS[s] ?? s;
export const payStatusLabel = (s: string) => PAY_STATUS[s] ?? s;

export const footerNav = "🏠 *0*  Main menu";

export function menuText(store: string) {
  return [
    "🏪 *" + store + "*",
    LINE,
    "",
    "🛍️ *1*  Browse products & order",
    "📦 *2*  My order history",
    "🔍 *3*  Track my last order",
    "",
    LINE,
    "👉 Please reply with a number to continue.",
  ].join("\n");
}

export const greeting = (template: string, name: string, store: string) =>
  template.replace(/\{name\}/g, name).replace(/\{store\}/g, store);

export function productListText(cur: string, rows: { name: string; price: string }[]) {
  if (!rows.length) return ["😔 *No products available*", "", "All our products are currently out of stock. Please check back soon.", "", footerNav].join("\n");
  return [
    "🛍️ *Our Products*",
    LINE,
    "",
    ...rows.map((r, i) => "*" + (i + 1) + ".*  " + r.name + "\n      💰 " + money(cur, Number(r.price))),
    "",
    LINE,
    "👉 Reply with the *product number* to select.",
    footerNav,
  ].join("\n");
}

export function productDetailText(cur: string, p: { name: string; description: string | null; price: string; stock: number }) {
  return [
    "✨ *" + p.name + "*",
    LINE,
    ...(p.description ? ["📝 " + p.description] : []),
    "💰 Price: *" + money(cur, Number(p.price)) + "*",
    "📦 Available: " + p.stock,
    LINE,
    "",
    "🔢 How many would you like?",
    "Please reply with a quantity, for example *1* or *2*.",
  ].join("\n");
}

export function cartText(cur: string, lines: string[], total: number, added = false) {
  return [
    ...(added ? ["✅ *Added to your cart*", ""] : []),
    "🛒 *Your Cart*",
    LINE,
    ...lines,
    LINE,
    "💳 *Total: " + money(cur, total) + "*",
    "",
    "*1*  ➕ Add more items",
    "*2*  ✅ Checkout & pay",
    "*3*  🗑️ Clear cart",
    footerNav,
  ].join("\n");
}

export function historyText(cur: string, orders: { orderNumber: string; total: string; status: string; paymentStatus: string }[]) {
  if (!orders.length) return ["📦 *Your Orders*", LINE, "", "You haven't placed any orders yet.", "", "🛍️ *1*  Browse products", footerNav].join("\n");
  return [
    "📦 *Your Recent Orders*",
    LINE,
    "",
    ...orders.map((o) => "🧾 *" + o.orderNumber + "*\n💰 " + money("₹", Number(o.total)) + "\n" + orderStatusLabel(o.status) + "  •  " + payStatusLabel(o.paymentStatus) + "\n"),
    LINE,
    "🛍️ *1*  Browse products",
    footerNav,
  ].join("\n");
}

export function trackText(cur: string, o: { orderNumber: string; total: string; status: string; paymentStatus: string } | undefined) {
  if (!o) return ["🔍 *Track Order*", LINE, "", "You don't have any orders yet.", "", "🛍️ *1*  Browse products", footerNav].join("\n");
  return [
    "🔍 *Order Status*",
    LINE,
    "🧾 Order: *" + o.orderNumber + "*",
    "📌 Status: " + orderStatusLabel(o.status),
    "💳 Payment: " + payStatusLabel(o.paymentStatus),
    "💰 Total: *" + money(cur, Number(o.total)) + "*",
    LINE,
    ...(o.paymentStatus === "unpaid" ? ["", "💬 *4*  I have paid — send payment details"] : []),
    footerNav,
  ].join("\n");
}

export function payQrText(cur: string, orderNumber: string, total: number, instructions: string | null) {
  return [
    "🎉 *Order Placed Successfully!*",
    LINE,
    "🧾 Order: *" + orderNumber + "*",
    "💰 Amount to pay: *" + money(cur, total) + "*",
    LINE,
    "",
    "📲 *How to pay*",
    "1️⃣ Scan the QR code in this chat with any UPI app.",
    "2️⃣ Pay the *exact amount " + money(cur, total) + "* (including the paise). Do not round it.",
    "3️⃣ That's it! Your payment is detected automatically — no UTR needed.",
    ...(instructions ? ["", "ℹ️ " + instructions] : []),
    "",
    "⚡ Your coupon is delivered automatically right after the payment is confirmed.",
    "_Please wait 1–2 minutes after paying. If your coupon doesn't arrive, reply with your UTR number._",
  ].join("\n");
}

export function payLinkText(cur: string, orderNumber: string, total: number, link: string) {
  return [
    "🎉 *Order Placed Successfully!*",
    LINE,
    "🧾 Order: *" + orderNumber + "*",
    "💰 Amount to pay: *" + money(cur, total) + "*",
    LINE,
    "",
    "🔐 *Pay securely here:*",
    link,
    "",
    "⚡ Your coupon is delivered automatically once the payment is confirmed.",
    "If you have already paid and haven't received it within a few minutes, reply with your *UTR number*.",
  ].join("\n");
}

export function payManualText(cur: string, orderNumber: string, total: number, instructions: string | null) {
  return [
    "🎉 *Order Placed Successfully!*",
    LINE,
    "🧾 Order: *" + orderNumber + "*",
    "💰 Amount to pay: *" + money(cur, total) + "*",
    ...(instructions ? ["", "ℹ️ " + instructions] : []),
    LINE,
    "",
    "After paying, reply here with your *payment reference (UTR)*. Your coupon is sent once the payment is verified.",
  ].join("\n");
}

export const proofReceived = (orderNumber: string) =>
  ["🙏 *Thank you!*", LINE, "We have received your payment details for order *" + orderNumber + "*.", "", "🔎 Our team is verifying the payment. Your coupon will be sent here as soon as it is approved.", "", footerNav].join("\n");

export const askProof = (orderNumber: string) =>
  ["💬 *Payment details*", LINE, "Please send the *UTR / reference number (e.g. FMPIB6966… or 12 digits)* for order *" + orderNumber + "* (or a screenshot of the payment)."].join("\n");

// Account stock lines look like "email|password|2FAkey"; they are shown as separate labelled fields.
export function formatCode(c: string): string {
  if (!c.includes("|")) return "```" + c + "```";
  const [id, pw, ...rest] = c.split("|").map((x) => x.trim());
  const tfa = rest.join(" | ");
  const out = [(id.includes("@") ? "📧 *Email*" : "👤 *Username*") + "\n```" + id + "```"];
  if (pw) out.push("🔑 *Password*\n```" + pw + "```");
  if (tfa) out.push("🔐 *SECRET CREDENTIALS*\n```" + tfa + "```");
  return out.join("\n\n");
}

export const couponDelivery = (orderNumber: string, groups: [string, string[]][]) =>
  [
    "🎉 *Payment Confirmed!*",
    LINE,
    "🧾 Order: *" + orderNumber + "*",
    "",
    "🎁 *Your " + (groups.some(([, cs]) => cs.some((x) => x.includes("|"))) ? "account details" : "coupon code" + (groups.some(([, c]) => c.length > 1) || groups.length > 1 ? "s" : "")) + "*",
    "",
    ...groups.map(([n, codes]) => "🏷️ *" + n + "*\n" + codes.map(formatCode).join("\n\n— — —\n\n") + "\n"),
    LINE,
    "Thank you for shopping with us! 💚",
    "🛍️ Reply *0* anytime to place another order.",
  ].join("\n");

export const paymentRejected = (orderNumber: string) =>
  ["⚠️ *Payment Not Verified*", LINE, "We couldn't verify the payment for order *" + orderNumber + "*, so the order has been cancelled.", "", "If you have already paid, please contact us with your UTR number.", "🏠 Reply *0* to return to the menu and try again."].join("\n");

export const notAvailable = (msg: string) => ["⚠️ *Sorry*", LINE, msg, "", "🛍️ *1*  Browse products", "🗑️ *3*  Clear cart"].join("\n");
export const invalidChoice = (hint: string) => ["🤔 *Sorry, I didn't understand that.*", "", hint, footerNav].join("\n");

export const paymentExpired = (orderNumber: string) =>
  [
    "⚠️ *Order Cancelled*",
    LINE,
    "🧾 Order: *" + orderNumber + "*",
    "",
    "Unfortunately, we could not receive a valid payment for this order, so it has been cancelled and your items have been released.",
    "",
    "🕐 Please wait *10 minutes* and then place your order again.",
    "",
    "If you have already paid, please contact us with your UTR number and we will help you right away. 💚",
    "",
    "🏠 Reply *0* to return to the menu.",
  ].join("\n");

export function productInfoConfirm(cur: string, p: { name: string; description: string | null; stock: number }, unit: number, qty: number) {
  return [
    "✨ *" + p.name + "*",
    LINE,
    ...(p.description ? ["📝 " + p.description] : []),
    "💰 Price: *" + money(cur, unit) + "*" + (qty > 1 ? "  ×  " + qty + "  =  *" + money(cur, unit * qty) + "*" : ""),
    "📦 Available: " + p.stock,
    LINE,
    "",
    "🛒 Would you like to buy this?",
    "Reply *Yes* and I will send the payment details right away.",
  ].join("\n");
}

export function catalogText(cur: string, storeName: string, rows: { name: string; price: number }[]) {
  if (!rows.length) return ["😔 *No products available right now*", "", "Please check back soon."].join("\n");
  return [
    "🛍️ *" + storeName + "*",
    LINE,
    ...rows.map((r) => "▫️ " + r.name + "  —  *" + money(cur, r.price) + "*"),
    LINE,
    "✍️ Type the *name of the product* you want, and I will send you the details.",
  ].join("\n");
}

export function welcomeText(name: string | null, store: string) {
  const n = name?.trim() || "there";
  return [
    "👋✨ *HELLO, " + n.toUpperCase() + "!* 😊💖",
    "",
    "🎉 *WELCOME TO " + store.toUpperCase() + "* 🛍️🌟",
    "",
    LINE,
    "",
    "⚡ *Instant delivery on WhatsApp* 🚀📲",
    "",
    "🎟️ *Genuine coupons and accounts* 💯✅",
    "",
    "🛡️ *Warranty and replacement support* 🔄🤝",
    "",
    "💳 *Safe UPI payments* 🔒💸",
    "",
    "❤️ *Friendly help, always* 🙌",
    "",
    LINE,
    "",
    "🛒 *WHAT WOULD YOU LIKE TO BUY TODAY?* 🤩",
    "",
    "✍️ _Just type the product name and I'll share the details_ 🎁",
  ].join("\n");
}

export const replacementAskOrder = () =>
  ["🔄 *Replacement request*", LINE, "Sorry about the trouble! Please send your *Order ID* (it looks like *ORD-XXXXXX*) and I will check your warranty.", "", "Reply *cancel* to stop."].join("\n");

export const replacementPick = (orderNumber: string, rows: string[]) =>
  ["🧾 Order *" + orderNumber + "*", LINE, "Which product needs a replacement?", ...rows, LINE, "👉 Reply with the *number*."].join("\n");

export const replacementDelivered = (orderNumber: string, productName: string, code: string, warrantyEnd: string, claimDays: number) =>
  [
    "✅ *Replacement Delivered*",
    LINE,
    "🧾 Order: *" + orderNumber + "*",
    "",
    "🏷️ *" + productName + "*",
    formatCode(code),
    "",
    LINE,
    "🛡️ Warranty valid until *" + warrantyEnd + "*",
    "⏱️ If it stops working again, send your Order ID within *" + claimDays + " days* of today for another replacement.",
  ].join("\n");

export const replacementPending = (orderNumber: string, productName: string) =>
  ["⏳ *Replacement Approved*", LINE, "🧾 Order: *" + orderNumber + "*", "🏷️ " + productName, "", "Your replacement is approved, but we are out of stock for a moment. We will send it here as soon as it is available."].join("\n");

export const usdtHint = () => "💲 Want to pay with *USDT* instead? Just reply *USDT*.";

export const usdtConfirmAsk = (orderNumber: string) =>
  ["💲 *Pay with USDT*", LINE, "Order *" + orderNumber + "* will be paid in USDT (BEP20 network).", "", "👉 Reply *YES* to confirm, or *NO* to pay by UPI instead."].join("\n");

export const usdtPayText = (orderNumber: string, usdt: number, binanceId: string, address: string) =>
  [
    "💲 *USDT Payment*",
    LINE,
    "🧾 Order: *" + orderNumber + "*",
    "💰 Send exactly: *" + usdt.toFixed(4) + " USDT*",
    LINE,
    "",
    "🆔 *Binance ID:* " + binanceId,
    "",
    "🔗 *USDT address (BEP20 network only):*",
    address,
    "",
    "⚠️ Send the *exact amount* shown above (all digits) - this is how your payment is found.",
    "⚠️ Use only the *BEP20 (BSC)* network. Other networks will be lost.",
    "",
    "✅ Your order is delivered automatically once the payment arrives.",
  ].join("\n");

export const payChoiceText = (orderNumber: string, total: number, cur: string) =>
  ["🎉 *Order Placed Successfully!*", LINE, "🧾 Order: *" + orderNumber + "*", "💰 Amount: *" + money(cur, total) + "*", LINE, "", "💳 *How would you like to pay?*", "", "1️⃣  *UPI* (QR code)", "2️⃣  *USDT* (Binance / BEP20)", "", "👉 Reply *1* or *2*."].join("\n");
