import { pgTable, serial, text, integer, numeric, boolean, timestamp, jsonb, unique, uniqueIndex } from "drizzle-orm/pg-core";

export const productsTable = pgTable("products", {
  ownerId: text("owner_id").notNull().default(""),
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  description: text("description"),
  category: text("category"),
  sku: text("sku"),
  price: numeric("price", { precision: 10, scale: 2 }).notNull(),
  resellerPrice: numeric("reseller_price", { precision: 10, scale: 2 }),
  warrantyDays: integer("warranty_days"),
  claimWindowDays: integer("claim_window_days").notNull().default(0),
  autoReplacement: boolean("auto_replacement").notNull().default(false),
  stock: integer("stock").notNull().default(0),
  lowStockThreshold: integer("low_stock_threshold").notNull().default(5),
  active: boolean("active").notNull().default(true),
  announced: boolean("announced").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const customersTable = pgTable("customers", {
  ownerId: text("owner_id").notNull().default(""),
  id: serial("id").primaryKey(),
  phone: text("phone").notNull(),
  name: text("name"),
  simulated: boolean("simulated").notNull().default(false),
  notificationsOff: boolean("notifications_off").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [uniqueIndex("customers_owner_phone_uq").on(t.ownerId, t.phone)]);

export type OrderItemRow = { productId: number; name: string; quantity: number; unitPrice: number };

export const ordersTable = pgTable("orders", {
  ownerId: text("owner_id").notNull().default(""),
  id: serial("id").primaryKey(),
  orderNumber: text("order_number").notNull().unique(),
  customerId: integer("customer_id"),
  customerName: text("customer_name"),
  customerPhone: text("customer_phone").notNull(),
  status: text("status").notNull().default("pending"),
  paymentStatus: text("payment_status").notNull().default("unpaid"),
  total: numeric("total", { precision: 10, scale: 2 }).notNull(),
  paymentLink: text("payment_link"),
  paymentRef: text("payment_ref"),
  payMethod: text("pay_method").notNull().default("upi"),
  usdtAmount: numeric("usdt_amount", { precision: 14, scale: 4 }),
  paymentNote: text("payment_note"),
  replacementPhone: text("replacement_phone"),
  accountId: integer("account_id"),
  items: jsonb("items").$type<OrderItemRow[]>().notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  paidAt: timestamp("paid_at", { withTimezone: true }),
});

export const stockMovementsTable = pgTable("stock_movements", {
  ownerId: text("owner_id").notNull().default(""),
  id: serial("id").primaryKey(),
  productId: integer("product_id").notNull(),
  productName: text("product_name").notNull(),
  change: integer("change").notNull(),
  reason: text("reason").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const messagesTable = pgTable("whatsapp_messages", {
  ownerId: text("owner_id").notNull().default(""),
  id: serial("id").primaryKey(),
  phone: text("phone").notNull(),
  direction: text("direction").notNull(),
  body: text("body").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const botSessionsTable = pgTable("bot_sessions", {
  phone: text("phone").primaryKey(),
  state: text("state").notNull().default("idle"),
  data: jsonb("data").$type<Record<string, unknown>>().notNull().default({}),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const settingsTable = pgTable("settings", {
  ownerId: text("owner_id").notNull().default(""),
  id: integer("id").primaryKey().default(1),
  storeName: text("store_name").notNull().default("My Store"),
  currency: text("currency").notNull().default("₹"),
  greetingTemplate: text("greeting_template").notNull().default("👋 *Hello {name}!*\n\nWelcome to *{store}*. We are happy to have you here.\nThis is our automated assistant — you can browse products, place orders and track them right here in WhatsApp."),
  ownerUserId: text("owner_user_id"),
  adminPhone: text("admin_phone"),
  autoDeliverOnObserved: boolean("auto_deliver_on_observed").notNull().default(false),
  paymentInstructions: text("payment_instructions"),
  paymentQrImage: text("payment_qr_image"),
  upiId: text("upi_id"),
  binanceId: text("binance_id"),
  bep20Address: text("bep20_address"),
  usdtRate: numeric("usdt_rate", { precision: 10, scale: 2 }),
  promoEnabled: boolean("promo_enabled").notNull().default(false),
  promoGroupJid: text("promo_group_jid"),
  promoGroupName: text("promo_group_name"),
});

export const couponsTable = pgTable("coupons", {
  id: serial("id").primaryKey(),
  productId: integer("product_id").notNull(),
  code: text("code").notNull(),
  status: text("status").notNull().default("available"),
  orderId: integer("order_id"),
  soldAt: timestamp("sold_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

// Every FamApp "money received" email seen in Gmail, and the order it paid (if any).
export const paymentEmailsTable = pgTable("payment_emails", {
  ownerId: text("owner_id").notNull().default(""),
  id: serial("id").primaryKey(),
  emailId: text("email_id").notNull(),
  amount: numeric("amount", { precision: 12, scale: 2 }).notNull(),
  utr: text("utr"),
  receivedAt: timestamp("received_at", { withTimezone: true }).notNull(),
  orderId: integer("order_id"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [uniqueIndex("payment_emails_owner_email_uq").on(t.ownerId, t.emailId)]);

// WhatsApp (Baileys) login state, kept in the database so the link survives restarts and redeploys.
export const waAuthTable = pgTable("wa_auth", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
});

// One row per scheduled community promotion slot (posted or skipped), so restarts never repeat or burst-post.
export const promoPostsTable = pgTable("promo_posts", {
  ownerId: text("owner_id").notNull().default(""),
  id: serial("id").primaryKey(),
  day: text("day").notNull(),
  slot: integer("slot").notNull(),
  productId: integer("product_id"),
  postedAt: timestamp("posted_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [uniqueIndex("promo_posts_owner_day_slot_uq").on(t.ownerId, t.day, t.slot)]);

// Linked WhatsApp numbers. role "customer" or "reseller" answers chats at that price level; role "promo" only posts to the community.
export const waAccountsTable = pgTable("wa_accounts", {
  ownerId: text("owner_id").notNull().default(""),
  id: serial("id").primaryKey(),
  label: text("label").notNull(),
  role: text("role").notNull().default("customer"),
  replyOn: boolean("reply_on").notNull().default(true),
  promoOn: boolean("promo_on").notNull().default(false),
  promoGroupJid: text("promo_group_jid"),
  promoGroupName: text("promo_group_name"),
  promoAudience: text("promo_audience").notNull().default("customer"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

// Every warranty replacement request: delivered, waiting for stock, or rejected.
export const replacementsTable = pgTable("replacements", {
  ownerId: text("owner_id").notNull().default(""),
  id: serial("id").primaryKey(),
  orderId: integer("order_id").notNull(),
  orderNumber: text("order_number").notNull(),
  productId: integer("product_id").notNull(),
  productName: text("product_name").notNull(),
  customerPhone: text("customer_phone").notNull(),
  customerName: text("customer_name"),
  status: text("status").notNull().default("delivered"),
  newCouponId: integer("new_coupon_id"),
  note: text("note"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

// Giveaways: customers send "/redeem CODE" on WhatsApp to get one free coupon, until the limit is reached.
export const giveawaysTable = pgTable("giveaways", {
  ownerId: text("owner_id").notNull().default(""),
  id: serial("id").primaryKey(),
  code: text("code").notNull(),
  productId: integer("product_id").notNull(),
  productName: text("product_name").notNull(),
  limit: integer("limit_users").notNull(),
  redeemed: integer("redeemed").notNull().default(0),
  active: boolean("active").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [uniqueIndex("giveaways_owner_code_uq").on(t.ownerId, t.code)]);

export const giveawayRedemptionsTable = pgTable("giveaway_redemptions", {
  id: serial("id").primaryKey(),
  giveawayId: integer("giveaway_id").notNull(),
  phone: text("phone").notNull(),
  name: text("name"),
  couponId: integer("coupon_id").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [unique().on(t.giveawayId, t.phone)]);
