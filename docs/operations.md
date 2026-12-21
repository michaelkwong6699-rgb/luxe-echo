# Operations runbook

How Luxe Echo runs in production: deploying, backups, the restore drill, monitoring, alerts and security settings.
DESIGN.md §10–§11 set the requirements; DECISIONS.md records why things are done this way.

## Before going live

Run the go-live check with the production variables. It fails on anything that would hurt clients or the business:

```bash
npm run preflight -- --live
```

It checks that the test payment provider is off, `SITE_URL` is public https, `APP_SECRET` is strong, every enabled payment
provider has live keys, every country can pay, no dev staff accounts are active, and (M6) that the legal identity
(`LEGAL_*`), Turnstile, Sentry and the backup bucket are configured.

Also, by hand:

- Have counsel review the terms, privacy notice, shipping and returns and imprint (`src/content/pages`), and set `LEGAL_*`.
- Set the RDS automated backup retention to 30 days, and the R2 lifecycle rules (below and docs/deploy.md).
- Create real staff with `npm run staff:create`; each enrols an authenticator at first sign-in.
- Point the PSP webhooks at `/api/v1/webhooks/<provider>` and the uptime monitor at `/api/health`.

## Deploying

The website runs on Vercel and the worker, search and backups on an AWS Lightsail instance; the database is AWS RDS.
Setup and the release steps are in [deploy.md](deploy.md). Order of a release:

1. `npx prisma migrate deploy` (Vercel's build with `MIGRATE_ON_BUILD=true`, and the `migrate` service on Lightsail).
2. The new website goes live on Vercel; the workflow restarts the `worker`. The worker runs scheduled jobs (payment
   health every 15 minutes, CRM daily, expiries).
3. Check `/api/health` returns `{"status":"ok"}` and the error rate in Sentry.

Catalogue pages are cached for 5 minutes and refreshed at once when products change in the admin. After a deploy every
page is rebuilt on its first visit.

## Backups

| What | How | Kept |
|---|---|---|
| Daily full dump | `scripts/backup/backup.mjs` (`pg_dump` custom format + manifest with checksum and row counts) | 30 days locally, 30 days in R2 |
| Point in time between dumps | RDS automated backups (point-in-time restore to any second) | 30 days |
| Uploaded media | R2 bucket (versioning recommended) | — |

Run it:

```bash
# Production: the backup service in deploy/lightsail/docker-compose.yml runs daily at BACKUP_AT
# Local Docker Compose: a daily backup at BACKUP_AT (UTC, default 02:30)
docker compose --profile ops up -d backup
# Once, now
docker compose --profile ops run --rm backup /app/backup.mjs
# Without Docker (needs PostgreSQL 16 client tools)
npm run backup:run
```

Copies go to R2 when `BACKUP_BUCKET`, `R2_ACCOUNT_ID` and a key are set (`BACKUP_R2_ACCESS_KEY_ID` /
`BACKUP_R2_SECRET_ACCESS_KEY`, ideally a key limited to that bucket). Archives are stored under
`<BACKUP_PREFIX>/<date>/`, with `latest.json` pointing to the newest. In the R2 dashboard, add a lifecycle rule on the
bucket that deletes objects under the prefix after 30 days.

## Restore drill (quarterly)

The drill restores the newest archive into a throwaway database, checks it, writes a report and drops the database.
It never touches the live database.

```bash
docker compose --profile ops run --rm backup /app/restore-drill.mjs          # newest local archive
npm run backup:drill -- --from-r2                                             # newest archive in R2
npm run backup:drill -- --file .data/backups/luxe-echo-20261220T043437Z.dump --keep   # keep it to inspect
```

Checks: the archive checksum, row counts of the main tables against the manifest, all migrations applied, every order
total adds up, no negative stock. It exits non-zero if anything fails.

GitHub Actions runs it on the 1st of January, April, July and October (`.github/workflows/restore-drill.yml`), or by
hand from the Actions tab. With the repository secrets `R2_ACCOUNT_ID`, `BACKUP_BUCKET`, `BACKUP_PREFIX`,
`BACKUP_R2_ACCESS_KEY_ID` and `BACKUP_R2_SECRET_ACCESS_KEY` it restores the production archive; without them it proves
the tooling on a seeded database. The report is kept as a workflow artifact; record the result and restore time.

### Restoring for real

1. Stop the `web` and `worker` services (or put the site in maintenance) so nothing writes.
2. Restore the chosen dump into a new database: `createdb luxe_echo_restored && pg_restore --no-owner --no-privileges --exit-on-error -d <url> <dump>`.
   For a point in time between dumps, use RDS "Restore to point in time", which creates a new instance; point
   `DATABASE_URL` at it.
3. Run `npx prisma migrate deploy` against it (applies any migrations newer than the dump).
4. Point `DATABASE_URL` at it, start the services, check `/api/health`, then reindex search: `npm run search:reindex`.
5. Payments that arrived while restoring are replayed by the PSPs (webhooks retry); each is booked once.

## Monitoring and alerts

- **Errors:** Sentry (`SENTRY_DSN`, `SENTRY_ENVIRONMENT`, `APP_VERSION`), from the server and the browser. Each report
  carries the request id.
- **Logs:** one JSON line per event on stdout, with `requestId` (also returned as the `x-request-id` header, so a
  client's report can be matched to the logs). Keep 30 days.
- **Health:** `GET /api/health` checks the database and Redis; returns 503 when either is down.
- **Payment failures:** if more than 25 % of the last hour's payments failed (at least 10 attempts), owners and managers
  get an email, at most every 2 hours (`PAYMENT_ALERT_THRESHOLD`, `PAYMENT_ALERT_MIN_ATTEMPTS`). Check the PSP dashboards
  and the payment settings in the admin; a provider can be switched off there.
- **Client Care:** overdue tickets escalate to owners and managers by email.

## Security settings

- Passwords: Argon2id. Client sign-in: 5 attempts per email per 15 minutes, 20 per IP. Staff: password plus authenticator code.
- Bot checks: Cloudflare Turnstile on public forms (`TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY`).
- Headers: CSP, HSTS (one year, subdomains), no framing, `nosniff`, strict referrer; API responses are `private, no-store`.
- Uploads: JPEG, PNG, WebP, MP4 up to 20 MB, checked by content.
- Admin: optional IP allowlist (Settings → Security); behind a CDN set `CLIENT_IP_HEADER` (e.g. `cf-connecting-ip`).
- Secrets only in the server environment; nothing secret is sent to the browser (a unit test fails the build otherwise).
- Privacy requests: clients download their data from Account → Settings; staff with the privacy permission export or
  erase a client from the client's page in the admin. Every export and erasure is in the audit log.
