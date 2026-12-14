# Luxe Echo

Original leather goods, ready-to-wear and footwear — made by hand in small runs. *Crafted to resonate.*

The full product and engineering spec is in [`DESIGN.md`](DESIGN.md); decisions taken along the way are in [`DECISIONS.md`](DECISIONS.md).

## Run it

```bash
docker compose up --build
```

Then open <http://localhost:3000> (redirects to `/en`). Compose starts Postgres 16, Redis 7, Meilisearch, a one-shot `migrate` job (migrations + idempotent seed of 40 products), the web app and the worker. Health: <http://localhost:3000/api/health>.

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
```

## Layout

See DESIGN.md §3. Highlights: `src/app/(shop)/[locale]` storefront, `src/app/(admin)/admin` admin (M4), `src/modules/*` domain services, `src/db/schema.prisma` + `src/db/migrations`, `src/messages/*.json` (EN source; other locales `TODO_TRANSLATE`, falling back to English at runtime), `src/styles/tokens.css` design tokens.

## Milestones

| | Scope | Status |
|---|---|---|
| M1 | Scaffold, tokens, UI primitives, layout, i18n, full migration, 40-product seed | ✅ accepted |
| M2 | Listing, product page, search, bag | ✅ awaiting acceptance |
| M3 | Checkout, payments, orders, email, account | — |
| M4 | Admin: products, orders, customers, QC photography | — |
| M5 | CRM, appointments, automation | — |
| M6 | Performance, SEO, security, accessibility, backups, docs | — |
