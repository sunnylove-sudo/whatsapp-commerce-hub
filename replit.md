# WhatsApp Commerce Hub

Multi-tenant WhatsApp digital-commerce and coupon-store automation hub with live Baileys WhatsApp bot integration, automated UPI/USDT Gmail payment verification, coupon inventory, warranties, giveaways, promotions, and SaaS plan controls.

## Run & Operate

- `pnpm --filter @workspace/api-server run dev` — build & run the Express API server
- `pnpm --filter @workspace/dashboard run dev` — run the React + Vite web console
- `pnpm run typecheck` — full typecheck across all packages
- `pnpm --filter @workspace/api-spec run codegen` — regenerate React Query hooks and Zod schemas from `lib/api-spec/openapi.yaml`
- `pnpm --filter @workspace/db run push` — push Drizzle schema changes to PostgreSQL (dev only)
- Required env: `DATABASE_URL`, `CLERK_PUBLISHABLE_KEY`, `CLERK_SECRET_KEY`, `VITE_CLERK_PUBLISHABLE_KEY`, `SESSION_SECRET`

## Stack

- pnpm workspaces, Node.js 24, TypeScript 5.9
- Frontend: React 19, Vite, Tailwind CSS v4, Radix UI, TanStack React Query, Recharts, Wouter, `@clerk/react`
- API: Express 5, `@clerk/express`, `@whiskeysockets/baileys`, `qrcode`, Pino structured logging
- DB: PostgreSQL + Drizzle ORM (`lib/db/src/schema/store.ts`, `lib/db/src/schema/users.ts`)
- Validation & Codegen: Zod (`zod/v4`), Orval from `lib/api-spec/openapi.yaml`

## Where things live

- `lib/db/src/schema/` — PostgreSQL tables (`store.ts`, `users.ts`)
- `lib/api-spec/openapi.yaml` — OpenAPI 3.1 contract driving `@workspace/api-client-react` and `@workspace/api-zod`
- `artifacts/api-server/src/` — Express routes, Clerk proxy & owner middleware, WhatsApp bot, payment/Gmail/promo/replacement engines
- `artifacts/dashboard/src/` — Redesigned React + Vite web console, landing page, and Clerk auth screens

## Architecture decisions

- Multi-tenant isolation via `owner_id` across all store tables, keyed by Clerk user ID in `requireOwner` middleware.
- Baileys WhatsApp auth state persists in PostgreSQL (`wa_auth`) so linked devices survive restarts.
- `vite.config.ts` disables lightningcss optimization (`tailwindcss({ optimize: false })`) to preserve Clerk `@layer` ordering in production builds.
- `api-server/build.mjs` marks `@whiskeysockets/baileys` and `qrcode` external for clean esbuild bundling.
