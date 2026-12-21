# Luxe Echo

Original leather goods, ready-to-wear and footwear — made by hand in small runs. *Crafted to resonate.*

The full product and engineering spec is in [`DESIGN.md`](DESIGN.md); decisions taken along the way are in [`DECISIONS.md`](DECISIONS.md).

## Run it

```bash
docker compose up --build
```

Then open <http://localhost:3000> (redirects to `/en`). Compose starts Postgres 16, Redis 7, Meilisearch, a one-shot `migrate` job (migrations + idempotent seed of 40 products), the web app and the worker. Health: <http://localhost:3000/api/health>.

Compose also starts **Mailpit** (<http://localhost:8025>), which catches every email the shop sends locally. Compose runs with `PAYMENTS_TEST_MODE=true`, which adds a local test payment page (approve / decline / cancel) so the full order flow works without any payment account. Never enable it on staging or production.

### Payments sandbox (Stripe, PayPal, Mollie, Infini)

Set `STRIPE_SECRET_KEY` (an `sk_test_…` key) and `STRIPE_WEBHOOK_SECRET` in your shell or `.env` before `docker compose up`, and point a Stripe test webhook (or `stripe listen --forward-to localhost:3000/api/v1/webhooks/stripe`) at `/api/v1/webhooks/stripe`. Checkout then uses hosted Stripe Checkout.

PayPal: set `PAYPAL_CLIENT_ID`, `PAYPAL_CLIENT_SECRET` and `PAYPAL_WEBHOOK_ID` (sandbox app; `PAYPAL_ENV=sandbox`). Mollie: set `MOLLIE_API_KEY` (`test_…`).

Infini Business: set `INFINI_KEY_ID`, `INFINI_PRIVATE_KEY` (the Ed25519 key whose public half is uploaded in Infini's Developer page) and `INFINI_WEBHOOK_SECRET`, with `INFINI_ENV=sandbox`. Point the Infini webhook at `/api/v1/webhooks/infini` and subscribe to `order.completed`, `order.expired`, `order.processing` and `order.late_payment`. In the Infini dashboard enable only stablecoins as crypto tokens. US clients see stablecoin payment only; elsewhere Infini also offers card, Apple Pay and Google Pay.

Checkout lists every available provider for the billing country in the configured order, first one preselected. The owner switches providers on or off and reorders regions in the admin (Settings → Payments); until something is saved there, `PAYMENTS_<PROVIDER>_ENABLED` and `PAYMENTS_ORDER_<REGION>` apply (see `.env.example`). Before a staging or production release run `npm run preflight` (add `-- --live` for production) with that environment's variables: it fails if `PAYMENTS_TEST_MODE` is on, if a payment setting is invalid, or if any delivery country has no way to pay.

### Admin

Open <http://localhost:3000/admin>. Every staff account signs in with a password and an authenticator app (TOTP, required), is signed out after 15 minutes idle, and sees only what its role allows. The local `dev` seed creates one account per role, `owner@luxeecho.test`, `manager@…`, `ops@…`, `support@…`, `warehouse@…` and `content@…`, all with the password `atelier-admin-dev`. Their authenticator is preset: `npm run staff:dev-code -- owner` prints the current code and the secret to add to an app. These accounts exist only in the dev seed (the seed refuses the `dev` profile on a public site) and `npm run preflight` fails if any is active.

On staging and production create the first owner from the server, then sign in and enrol the authenticator:

```bash
npm run staff:create -- owner@yourdomain.com owner "Your Name"   # prints a temporary password once
```

What is where: **Orders** (queues for review, QC, to ship; timeline; QC photographs per piece and the client's approval; split shipments; refunds through Stripe, PayPal and Mollie, recorded by hand for Infini; price changes before payment), **Products** (details, provenance, 27-point QC checklist, size × colour matrix, images, CSV), **Clients** (search, tags, notes, CSV, and a 360° view: preferences, return rate, RFM, email engagement, tickets, appointments), **Client Care** (tickets from the form, email and WhatsApp; SLA; macros), **Appointments** (calendar, confirm, move, outcome; weekly availability), **Leads** (kanban), **Segments**, **Campaigns** (block editor, test send, schedule, stats) and **Automations**, **Settings** (payments, admin IP allowlist) and **Staff**. Every change is written to the audit log.

`scripts/order-advance.ts` still moves an order from the command line (for scripts and emergencies).

## Develop locally

```bash
cp .env.example .env
docker compose up -d postgres redis meilisearch
npm install
npm run db:migrate && npm run db:seed
npm run dev
```

## Quality gates

```bash
npm run typecheck   # tsc --noEmit
npm run lint        # eslint
npm run lint:brand  # brand originality guard (no replica wording, no other houses)
npm test            # vitest
npm run test:e2e    # playwright (needs the app running; E2E_BASE_URL to override)
npm run preflight -- --live  # go-live check with production variables
```

## Operations

Hosting (Vercel, AWS RDS and Lightsail, Cloudflare R2) and how to set it up and release: [docs/deploy.md](docs/deploy.md). Backups and the restore drill, monitoring and alerts, and the go-live checklist: [docs/operations.md](docs/operations.md).

## Layout

See DESIGN.md §3. Highlights: `src/app/(shop)/[locale]` storefront, `src/app/(admin)/admin` admin (M4), `src/modules/*` domain services, `src/db/schema.prisma` + `src/db/migrations`, `src/messages/*.json` (EN source; other locales `TODO_TRANSLATE`, falling back to English at runtime), `src/styles/tokens.css` design tokens.

## Milestones

| | Scope | Status |
|---|---|---|
| M1 | Scaffold, tokens, UI primitives, layout, i18n, full migration, 40-product seed | ✅ accepted |
| M2 | Listing, product page, search, bag | ✅ accepted |
| M3 | Checkout, payments, orders, email, account | ✅ accepted (PSP sandbox runs pending) |
| M4 | Admin: products, orders, customers, QC photography, settings, staff | ✅ accepted |
| M5 | CRM, Client Care, appointments, automation | ✅ accepted |
| M6 | Performance, SEO, security, accessibility, backups, docs | accepted, merged (PR #8) |
