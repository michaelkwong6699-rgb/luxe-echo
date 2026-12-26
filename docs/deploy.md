# Hosting and deployment

Luxe Echo runs on Vercel, AWS and Cloudflare (decided 2026-12-21, DECISIONS.md "Hosting"). Everything is in
Frankfurt. The same code runs locally with `docker compose up` as before.

| Piece | Where | Notes |
|---|---|---|
| Website and API | Vercel Pro, functions in `fra1` (`vercel.json`) | Builds with `npm run vercel-build` |
| Worker (emails, expiries, automations, payment alerts) | AWS Lightsail, Docker (`deploy/lightsail`) | Long-running, so it cannot run on Vercel |
| Search | Meilisearch on the same Lightsail instance | Reached by the website through a Cloudflare Tunnel |
| Database | AWS RDS for PostgreSQL 16 | Public endpoint with TLS; 30-day automated backups (point-in-time restore) |
| Redis | Upstash, installed from the Vercel Marketplace | AWS ElastiCache is VPC-only and unreachable from Vercel |
| Photographs, backups | Cloudflare R2 | Browser uploads go straight to R2 |
| DNS, bot check | Cloudflare (DNS, Turnstile, Tunnel) | Records for the website are DNS only (grey cloud) |

| Environment | Website | Worker and search | Database | Redis |
|---|---|---|---|---|
| Production | Vercel Production, `luxeecho.com`, branch `main` | Lightsail 4 GB | RDS `db.t4g.small`, backups 30 days | Upstash fixed 250 MB |
| Staging | Vercel custom environment `staging`, `staging.luxeecho.com`, branch `staging`, Deployment Protection on | Lightsail 2 GB | RDS `db.t4g.micro`, backups 1 day | Upstash pay as you go |

## Vercel-only beta (2026-12-26)

Until the AWS and Cloudflare accounts exist, the site runs for internal testing on Vercel alone, with a Neon
database from the Vercel Marketplace (already installed on the team). Same code; the difference is configuration:

| Piece | Beta | Full setup |
|---|---|---|
| Database | Neon, `fra1`, pay as you go, scales to zero when idle | RDS |
| Redis | none (`REDIS_URL` unset): no cache, rate limits in the `rate_limits` table | Upstash |
| Background jobs | Vercel Cron, hourly and daily (`vercel.json` → `/api/cron/<group>`, `CRON_SECRET`); emails send inline | Lightsail worker; the cron routes answer 409 |
| Search | the database (`MEILI_HOST` unset) | Meilisearch |
| Photographs | Vercel Blob (`BLOB_READ_WRITE_TOKEN`), through the server, at most 4 MB per upload request | R2, direct from the browser |
| Email | logged only unless `RESEND_API_KEY` is set | Resend |

Jobs run hourly rather than every few minutes so the database can scale to zero between runs; every job works
from database state, so a slower cadence only delays it (an unpaid order is released up to an hour late, a
campaign goes out within the hour).

Setup, all in the Vercel dashboard of the team:

1. The project `luxe-echo` imported from GitHub (framework Next.js).
2. Storage → Create → Neon, region Frankfurt (`fra1`), connected to the project (sets `DATABASE_URL` and
   `DATABASE_URL_UNPOOLED`). Storage → Create → Blob, connected to the project (sets `BLOB_READ_WRITE_TOKEN`).
3. Environment variables for Production: `SITE_URL` (the project's `.vercel.app` address), `APP_SECRET` (32+
   random characters), `CRON_SECRET` (random), `MIGRATE_ON_BUILD=true`, `SEED_ON_BUILD=staging`,
   `CLIENT_IP_HEADER=x-real-ip`, and, typed in by the owner as sensitive variables, `BOOTSTRAP_OWNER_EMAIL` and
   `BOOTSTRAP_OWNER_PASSWORD`. Never `PAYMENTS_TEST_MODE` (the release guard refuses it).
4. Deploy. The build migrates, seeds the catalogue (never sample clients or reviews) and creates the owner. Sign in
   at `/admin/login`, set up the authenticator app, then delete the two `BOOTSTRAP_OWNER_*` variables.

Moving to the full setup later: set `REDIS_URL`, `MEILI_HOST` and the `R2_*` variables, run the worker; the cron
routes then step aside on their own. `npm run preflight -- --live` reports beta mode as an error, so it cannot reach
the launch by accident.

## What changed in the code for Vercel

- **Uploads.** Vercel functions accept at most 4.5 MB per request. Product media and QC photographs (up to 20 MB) are
  PUT by the browser to R2 with pre-signed URLs (`/api/v1/admin/uploads`, ten minutes, under `staging/`). The upload
  endpoint then reads them back, checks the bytes exactly as before, stores them under their final key and deletes the
  staging copy. Without R2 (local) the browser posts the files as before. CSV imports are limited to 4 MB.
- **Database pool.** On Vercel each function instance gets `connection_limit=3` (`DB_POOL_SIZE`) unless `DATABASE_URL`
  sets one.
- **Migrations.** `npm run vercel-build` runs `prisma migrate deploy` when `MIGRATE_ON_BUILD=true` (production and
  staging only). The worker deploy runs it too; Prisma's lock prevents a race.
- **Protected staging.** Webhooks reach the protected staging site with Vercel's automation bypass secret appended to
  the URL as `?x-vercel-protection-bypass=…`. Mollie's URL is built by the code and gets it automatically
  (`VERCEL_AUTOMATION_BYPASS_SECRET`, never in production).
- **Visitor country.** Read from `x-vercel-ip-country` (already supported), so EU prices include VAT as before.

## One-time setup

Nothing here costs money until the services are created. Keys go only into the services' environment variables,
never into chat or the repository.

### Cloudflare

1. Add the `luxeecho.com` zone and move the domain's name servers to Cloudflare.
2. R2: create the bucket `luxe-echo-media` (and `luxe-echo-media-staging`). Connect the custom domain
   `media.luxeecho.com` (staging: `media-staging.luxeecho.com`); that is `R2_PUBLIC_URL`. Create an API token with
   Object Read & Write on the bucket (`R2_ACCESS_KEY_ID` / `R2_SECRET_ACCESS_KEY`).
3. R2 CORS policy on each bucket, so the admin can upload from the browser:
   ```json
   [{ "AllowedOrigins": ["https://luxeecho.com", "https://www.luxeecho.com", "https://staging.luxeecho.com"],
      "AllowedMethods": ["PUT"], "AllowedHeaders": ["content-type"], "MaxAgeSeconds": 3600 }]
   ```
4. R2 lifecycle rules: delete objects under `staging/` after 1 day; under `db/` (backup bucket) after 30 days.
5. Turnstile: add a widget for `luxeecho.com` and `staging.luxeecho.com` (`TURNSTILE_SITE_KEY` / `TURNSTILE_SECRET_KEY`).
6. Zero Trust → Networks → Tunnels: create a tunnel per environment. Public hostname `search.luxeecho.com`
   (staging: `search-staging.luxeecho.com`) → service `http://meilisearch:7700`. Copy the tunnel token for the
   Lightsail `.env`. The website's `MEILI_HOST` is `https://search.luxeecho.com`.

### AWS (region eu-central-1, Frankfurt)

1. RDS → Create database: PostgreSQL 16, single-AZ, `db.t4g.small` (staging `db.t4g.micro`), 20 GB gp3, public access
   yes, automated backups 30 days (staging 1 day), deletion protection on. Security group: inbound 5432 from anywhere
   (Vercel has no fixed addresses); TLS is enforced (`rds.force_ssl` is on by default in PostgreSQL 16).
2. Create the app's own database user that owns only the `luxe_echo` database, with a long random password.
   `DATABASE_URL=postgresql://luxe_app:<password>@<endpoint>:5432/luxe_echo?sslmode=require`.
3. Lightsail → Create instance in Frankfurt: Ubuntu 24.04, 4 GB (staging 2 GB). Firewall: SSH only. Install Docker
   (`curl -fsSL https://get.docker.com | sh`), add a read-only deploy key to the GitHub repository, clone it to
   `/opt/luxe-echo`, copy `deploy/lightsail/env.example` to `deploy/lightsail/.env` and fill it in, then
   `docker compose -f deploy/lightsail/docker-compose.yml up -d --build`.

### Vercel

1. Import the GitHub repository into the team. Framework Next.js; build command is picked up from `vercel-build`.
2. Marketplace → Upstash Redis → Frankfurt. Production: fixed 250 MB plan, eviction off. Connect it to the project;
   `REDIS_URL` must be the `rediss://` address.
3. Settings → Environments: create the custom environment `staging` tracking the `staging` branch, domain
   `staging.luxeecho.com`. Production domain `luxeecho.com` (and `www` redirecting to it).
4. Settings → Deployment Protection: Vercel Authentication for previews and staging; enable Protection Bypass for
   Automation and keep its secret for the PSP webhook URLs on staging.
5. Settings → Environment Variables, per environment: everything in `.env.example` that applies, plus
   `MIGRATE_ON_BUILD=true` (production and staging only), `CLIENT_IP_HEADER=x-real-ip`,
   `MEILI_HOST=https://search…`. Do not give generic Preview deployments a `DATABASE_URL` unless they should use
   staging's.

### GitHub (worker deploys)

Create the environments `production` and `staging` (Settings → Environments). In each: variable `LIGHTSAIL_HOST`
(the static IP), `LIGHTSAIL_KNOWN_HOSTS` (`ssh-keyscan <ip>`), optional `LIGHTSAIL_USER` (default `ubuntu`), and the
secret `LIGHTSAIL_SSH_KEY` (a key allowed on that instance only). `.github/workflows/deploy-worker.yml` then updates
the instance on every push to `main` or `staging`.

## Releasing

1. Merge to `staging`: Vercel builds staging (migrating its database) and the workflow updates the staging worker.
2. Check staging, including `npm run preflight` with staging's variables, for example on the instance:
   `docker compose -f deploy/lightsail/docker-compose.yml run --rm worker npx tsx scripts/preflight.ts`.
3. Merge to `main`: the same for production. Run `preflight -- --live` before the first production release.
4. Roll back the website with Vercel's Instant Rollback; the worker by re-running the workflow on the previous commit.
