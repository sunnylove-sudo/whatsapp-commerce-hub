import { pgTable, text, integer, timestamp, serial } from "drizzle-orm/pg-core";

// One row per registered account. Plan limits are set by the admin.
export const usersTable = pgTable("users", {
  clerkUserId: text("clerk_user_id").primaryKey(),
  email: text("email").notNull().default(""),
  name: text("name"),
  plan: text("plan").notNull().default("Free"),
  maxNumbers: integer("max_numbers").notNull().default(1),
  maxProducts: integer("max_products").notNull().default(5),
  activeUntil: timestamp("active_until", { withTimezone: true }),
  status: text("status").notNull().default("active"),
  googleClientId: text("google_client_id"),
  googleClientSecret: text("google_client_secret"),
  gmailEmail: text("gmail_email"),
  gmailRefreshToken: text("gmail_refresh_token"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

// A user's request to buy a plan; paid automatically when the matching payment email reaches the admin mailbox.
export const planOrdersTable = pgTable("plan_orders", {
  id: serial("id").primaryKey(),
  userId: text("user_id").notNull(),
  planKey: text("plan_key").notNull(),
  amount: text("amount").notNull(),
  method: text("method").notNull().default("upi"),
  usdtAmount: text("usdt_amount"),
  status: text("status").notNull().default("pending"),
  ref: text("ref"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  paidAt: timestamp("paid_at", { withTimezone: true }),
});
