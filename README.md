# WhatsApp Commerce Hub

A multi-tenant WhatsApp digital-commerce and coupon-store automation platform. Manage products, bulk coupon inventory, automated multi-number WhatsApp bots, automatic UPI/USDT payment verification via Gmail, warranty replacements, `/redeem` giveaways, scheduled community promotions, and SaaS subscription plans from one unified web console.

## Key Capabilities

- **Multi-Number WhatsApp Bot (`@whiskeysockets/baileys`)** — Link customer, reseller, and promotion WhatsApp numbers via QR code with persistent database-backed auth state, plus an interactive bot simulator.
- **Automated Payment Matching** — Match incoming UPI (FamApp) and Binance/USDT payment emails via Gmail OAuth, or approve/reject manual proofs with one click.
- **Instant Coupon Delivery & Stock Ledger** — Upload coupon codes in bulk per product, track available/reserved/sold states, and log every stock movement.
- **Warranty Replacements & Giveaways** — Automated claim-window replacements and `/redeem CODE` giveaway campaigns with per-user redemption limits.
- **Scheduled Community Promotions** — Automated daily product posts and custom text/image broadcasts to WhatsApp community groups.
- **Multi-Tenant SaaS & Admin Console** — Clerk authentication, per-tenant isolation, plan limits (numbers and products), self-serve UPI/USDT plan upgrades, and admin account management.

## Tech Stack

- **Monorepo**: pnpm workspaces, Node.js 20+, TypeScript 5.9
- **Frontend (`artifacts/dashboard`)**: React 19, Vite, Tailwind CSS v4, Radix UI, TanStack React Query, Recharts, Wouter, Clerk React
- **Backend (`artifacts/api-server`)**: Express 5, Drizzle ORM, PostgreSQL, Zod v4, Pino, Clerk Express, Baileys, QRCode
- **Shared Packages**: `@workspace/db`, `@workspace/api-spec` (OpenAPI 3.1 + Orval codegen), `@workspace/api-zod`, `@workspace/api-client-react`

## Environment Variables

| Variable | Required | Description |
| --- | --- | --- |
| `DATABASE_URL` | Yes | PostgreSQL connection string |
| `CLERK_PUBLISHABLE_KEY` | Yes | Clerk publishable key (server) |
| `CLERK_SECRET_KEY` | Yes | Clerk secret key (server) |
| `VITE_CLERK_PUBLISHABLE_KEY` | Yes | Clerk publishable key (frontend) |
| `SESSION_SECRET` | Yes | Random secret for HMAC-signing Gmail OAuth state |
| `ADMIN_EMAIL` | Optional | Admin user email (defaults to configured owner email) |
| `GMAIL_REDIRECT_URI` | Optional | Explicit Gmail OAuth callback URL (auto-derived from request host if omitted) |
| `PORT` / `BASE_PATH` | Per service | Port and URL base path for `api-server` and `dashboard` |

## Local Development

```bash
# 1. Install dependencies
pnpm install

# 2. Push database schema
pnpm --filter @workspace/db run push

# 3. Regenerate API client and Zod schemas (after editing lib/api-spec/openapi.yaml)
pnpm --filter @workspace/api-spec run codegen

# 4. Run full typecheck
pnpm run typecheck
```

## Notes

- Run only **one** instance per linked WhatsApp login (running multiple copies with the same auth state causes WhatsApp disconnect code 440).
- Deploy on an always-on server so WhatsApp Web sessions and background matchers stay connected continuously.
