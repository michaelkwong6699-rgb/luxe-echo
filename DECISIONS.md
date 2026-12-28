# DECISIONS

Decisions not covered by `DESIGN.md`, or that change the original v1.0 spec. Newest first. Each entry: date · decision · why · how to roll back.

## 2026-12-14 — Spec v2.0: repositioned as an original high-end luxury brand

**Context.** The v1.0 spec described a store selling "mirror-quality / 1:1" copies of other luxury houses' products. That is counterfeiting (trademark and design infringement) and the payment design was built to evade PSP bans. The owner agreed to reposition Luxe Echo as an **original** luxury D2C brand with its own designs, positioned at the high end rather than on price.

| # | Change | Why |
|---|---|---|
| D1 | Removed all replica / mirror / 1:1 / dupe / "same factories" framing from copy, data model and docs. | Original brand; avoids infringement and misleading claims. |
| D2 | Dropped `Product.brandRef`. Added `collectionLine`, `atelier`, `craftHours`, `editionSize`. | `brandRef` only existed to reference other houses' products. New fields back the "Provenance" card. |
| D3 | New tagline `Crafted to resonate.` replaces `Identical in the details. Different in the price.`; "Echo" now means lasting resonance, not "a cheaper second copy". | Price-led positioning is incompatible with luxury. |
| D4 | Removed "Why so cheap" block; replaced with an "Atelier" story block (§13.4). | Craftsmanship storytelling instead of price justification. |
| D5 | Removed the trademark-disclaimer footer (`not affiliated with any luxury house…`). Footer now carries normal legal links (Terms, Privacy, Imprint). | No third-party marks are used, so the disclaimer is unnecessary. |
| D6 | Payments: region-preferred PSP ordering is kept; **automatic failover only on technical failure** (timeout/5xx/outage), max 1 hop. Issuer declines, failed 3DS and PSP risk declines are **not** retried on another PSP; the customer is shown a clear message and may choose another method. All PSP accounts are opened under the real entity and real product category. | Retrying risk declines across processors is a ban-evasion pattern and breaches PSP terms. |
| D7 | Price bands raised (bags $1,200–4,800, RTW $480–2,800, footwear $690–1,650); target AOV ~$1,600, CVR 1.2%. Risk rule threshold moved from $400 to $3,000. | High-end positioning per owner. Numbers are system/seed baselines; final pricing is an ops decision. |
| D8 | Trust bar uses service promises instead of numeric claims (`40,000+ orders`, `12,000+ reviews`). | A new brand cannot truthfully claim those numbers. Re-introduce real stats once they exist. |
| D9 | Removed free-shipping progress bar ($180 threshold) and discount-led abandoned-cart emails; express delivery is complimentary on all orders; discount codes limited to invite/staff codes. | Discount mechanics undermine luxury positioning. |
| D10 | Added `Appointment` model (Client Care video appointments) and `Order.giftWrap / giftMessage`. | Expected services at this price point. |
| D11 | WhatsApp floating bubble replaced by a "Client Care" entry in the header. | Floating chat bubbles read as mass-market. |
| D12 | `/blog` renamed `/journal`. | Editorial tone. |
| D13 | Added CI check `npm run lint:brand` that fails on replica vocabulary and a denylist of other houses' names in `src/`. | Keeps D1 enforced over time. |

Rollback: none intended for D1, D2, D5, D6 (compliance). D3, D4, D7–D12 are product choices and can be revisited by the owner.

## 2026-12-14 — Design system v2 (elevated)

- Display face changed from Fraunces to **Cormorant Garamond** (variable). Higher stroke contrast reads more couture at large sizes. Body stays **Inter**. Both self-hosted via `@fontsource-variable/*` (adds two dependencies; required for local hosting without network font fetches at build). Rollback: swap the two imports in `src/app/fonts.css`.
- Palette warmed and deepened (`--ink #121110`, `--paper #FBF9F4`), `brass` renamed `gilt` (#9C7A4A) and restricted to focus rings and hairline accents. Added `--night-*` surfaces for the dark Atelier block and footer. Spacing scale extended with `--s-8` (144px) / `--s-9` (192px) for section rhythm.
- Buttons and inputs are square (0 radius).
- Until real photography exists, product images are **generated brand placeholders** (tonal ground + hairline silhouette in the product's colourway, served from `/api/placeholder/...` as SVG). No third-party imagery is used. Replace by uploading media in M4.

## 2026-12-14 — M1 technical choices

- **Prisma 6.19** (not 7.x): Prisma 7 requires driver adapters and a new config file; 6.x is the conservative, well-documented path for Next 15. Upgrade later in one PR.
- **TypeScript 5.9, ESLint 9 + eslint-config-next 15**: matched to Next 15 (TS 7 / ESLint 10 are not yet supported by Next 15 tooling).
- **next-intl** for i18n (locale-prefixed routes `/en`, `/de`…). Non-English message files contain `"TODO_TRANSLATE"` per spec; at runtime any `TODO_TRANSLATE` value falls back to English so pages never render the placeholder.
- **better-auth, BullMQ jobs, Meilisearch indexing, Sentry** are wired as config/skeletons only in M1 (env vars + compose services + worker process that boots and connects); full implementation in M2–M3 per milestones.
- Prisma schema lives at `src/db/schema.prisma`, migrations at `src/db/migrations` (per §3), configured via `package.json#prisma.schema`.
- The `grand_total` integrity rule is enforced with a raw SQL `CHECK` constraint appended to the initial migration (Prisma has no native CHECK support).
- Seed reviews and customer names are **dev-only sample data** (`SEED_PROFILE=dev`) and must never be seeded into staging/production.
- Product `origin` is left empty in seed data: origin claims (e.g. "Made in Italy") are legally regulated and must be filled in by ops from real supplier documentation.

## 2026-12-14 — M1 delivery notes

- **Docker base image is `node:22-bookworm`** (not Alpine/slim). It already contains OpenSSL for Prisma, so the build installs no OS packages and works behind restrictive networks. The runtime image currently carries full `node_modules` so the same image can run web, worker (`tsx`) and migrations. Slimming (standalone output, separate worker bundle) is scheduled for M6. Rollback: change the `FROM` lines.
- Homepage uses ISR (`revalidate = 300`) rendered on demand, so `next build` needs no database. Tag-based invalidation arrives with the admin (M4).
- Routes in the navigation that belong to M2+ (`/collections/*`, `/products/*`, `/cart`, `/journal`, `/pages/*`) render the localized 404 until built.
- `POST /api/v1/newsletter` records a *pending* consent + audit log; the confirmation email (double opt-in) and rate limiting/Turnstile are implemented with the notify worker in M3.
- Currency switching is displayed (USD) but not yet functional; FX and the switcher come with the cart in M2.

## 2026-12-14 — M2 catalog, search and bag

- **Listing filters run in memory** over the active products of a scope (category, collection or `all`), cached in Redis for 60 s. With a catalog of tens to low hundreds of pieces this is simpler and faster than SQL facets; revisit if the catalog passes ~2,000 variants. Facet counts exclude each facet's own filter so options never disappear while selected. Filtering is variant-level (a colour/size filter only matches pieces with that variant).
- **Currency is chosen client-side** (cookie `LE_CURRENCY`) so product and listing pages stay cacheable. USD is the base; EUR/GBP/CHF are converted with rates from `currency_rates` and rounded *up* to the next 5 major units for clean luxury price points. Charging currency and FX source are settled with payments in M3. Price-band filter labels are in USD for now.
- **`product_media.color`** added (migration `20261214114605_media_colour`) so the product gallery follows the selected colourway.
- **Bag**: token in an httpOnly cookie (`LE_CART`, 30 days); max 5 per line and never above stock; every change is audit-logged. Discount codes are **invite-only** (dev seed `ATELIER-PREVIEW`, 10%). Express delivery is shown as complimentary; duties and taxes are calculated at checkout. **Checkout is disabled** until M3 ships payments.
- **Search** uses Meilisearch (indexed by the compose `migrate` step and the worker) with a 1.5 s timeout and a Postgres `ILIKE` fallback, so search keeps working if Meilisearch is down. Queries are logged for merchandising.
- **Restock alerts** on sold-out sizes store a `restock:<SKU>` consent + audit entry; the email goes out with the notify worker in M3.
- Unknown collection/product slugs render the localized not-found page with `noindex`. Because the shop streams behind `loading.tsx`, the HTTP status is 200 rather than 404; acceptable for now, revisit with the SEO pass in M6.
- E2E tests wait for streamed Suspense segments to be revealed before interacting (production builds reveal them a moment after load).

## 2026-12-14 — M3 checkout, payments, orders, email, account

- **Own auth instead of better-auth.** The storefront needs only email + password, magic links and sessions. A small module (scrypt hashes, random session tokens stored as SHA-256, `LE_SESSION` httpOnly cookie, 30 days) is easier to audit than a framework plus adapters. Admin auth (M4) builds on the same session table.
- **Hosted Stripe Checkout** via the REST API (no card data touches our servers, 3-D Secure handled by Stripe). 3DS is requested for EU buyers and for any order above $3,000. Statement descriptor `LUXEECHO` is set at account level in the Stripe dashboard.
- **Payment router**: region preference (EU → Mollie, Stripe; elsewhere → Stripe, PayPal). It fails over **at most once and only on technical errors** (timeout, 5xx, 429). Issuer or risk declines are shown to the client and never retried on another provider.
- **All three PSPs are connected** (user decision, 2026-12-15). PayPal uses Orders v2: the buyer approves on PayPal and we capture on their return or on the `CHECKOUT.ORDER.APPROVED` webhook (fixed `PayPal-Request-Id`, so a double capture is harmless); PayPal webhooks are verified by PayPal's verify-signature API. Mollie uses the Payments API; its webhook carries only the payment id, so the state is always read back with our key. Mollie needs a public https webhook URL, so none is sent for localhost.
- **Status check on return**: when the client lands on the confirmation page we ask the PSP for the payment state (rate-limited, idempotent with webhooks), so orders confirm even if a webhook is late or cannot reach a sandbox.
- **Local test provider** is active only when `PAYMENTS_TEST_MODE=true` (compose/dev). It must never be enabled on staging or production.
- **Webhooks** are verified (signature + 5-minute tolerance) and idempotent (`webhook_events` unique on provider + event id). A paid event is checked against the order's amount and currency; any mismatch, or a payment on an order that is no longer awaiting payment, flags the order for review instead of trusting it.
- **Charge in the display currency.** Each line is converted with the same rounded price the client saw; discount and tax are applied to that. Duties and taxes are **DDP** using a standard-rate VAT table (US 0 for now). The table must be confirmed by a tax adviser before launch.
- **Stock is reserved when the order is placed** (conditional decrement, no overselling) for 45 minutes. A worker job every 5 minutes cancels unpaid orders past their reservation and releases stock.
- **Risk score** (country mismatch, disposable email, new client above $3,000, repeated failed payments). A score of 50 or more sets `review_required`, which blocks shipping until cleared.
- **Order states** follow DESIGN.md: paid orders move automatically to `qc_pending` (inspection and photography). Illegal transitions return 409. Until the M4 admin, staff advance orders with `scripts/order-advance.ts`.
- **Guest orders** are opened with an HMAC-signed link (`APP_SECRET`, required in production). A magic-link sign-in claims guest orders with the same email.
- **Email**: Resend when `RESEND_API_KEY` is set, otherwise Mailpit (`MAILPIT_URL`) locally, otherwise logged only. Sent via the BullMQ notify queue with an inline fallback; `email_logs.dedupe_key` stops duplicates. Newsletter and restock now use double opt-in.
- **Rate limits** are Redis fixed windows that fail open. `RATE_LIMIT_FACTOR` loosens them for automated tests (compose sets 50; production leaves it unset).
- **Account deletion** anonymises the client record (orders are kept for accounting) and ends all sessions.

## 2026-12-16 — Listing filters use full page loads

- **Problem.** In production builds, changing a listing's query (apply filters, remove a filter chip, sort, page) through a client-side transition sometimes did nothing: the server answered, but the router transition stayed suspended and the page never updated. It affected about 1 in 10 changes under load, more on mobile viewports, and only same-route changes (navigating between different pages was unaffected, 60/60). It reproduces on Next 15.5.29 and 15.5.31, and with `experimental.clientSegmentCache`.
- **Decision.** Query changes on listing pages are ordinary page loads (`listingUrl` + `window.location.assign` / plain anchors). The pages are server-rendered from a 60-second cache, so a full load is quick and always lands on the right results. Links to other pages keep client navigation.
- **Guard.** `e2e/catalog.spec.ts` repeats filter, chip and sort changes; 360 listing changes in a row passed after the change.
- **Revisit** with the Next 16 upgrade (M6): if same-route transitions are reliable there, restore soft navigation for a smoother feel.

## 2026-12-19 — Infini Business as a fourth payment provider; configurable payment options

- **Four providers side by side** (user request, 2026-12-19): Stripe, PayPal, Mollie and Infini Business. Infini uses its v2 acquiring API in hosted-checkout mode: requests are signed with Ed25519, webhooks are HMAC-SHA256 over `timestamp.event_id.body`, and after verifying a webhook the order is always read back from the API (as with Mollie), so events arriving late or out of order cannot mislead us.
- **Infini in the US is stablecoin only.** Infini does not offer cards, Apple Pay or Google Pay there, so US orders send `pay_methods = [crypto]` and checkout labels the option "Stablecoin". Elsewhere it offers stablecoin, card, Apple Pay and Google Pay (narrow with `INFINI_PAY_METHODS`). Which tokens appear is set in the Infini dashboard: enable only stablecoins. Infini is not offered for CHF orders (it does not settle CHF).
- **Payment settings are configuration for now** (`src/modules/payments/config.ts`): each provider can be switched off (`PAYMENTS_<PROVIDER>_ENABLED=false`) and each region has an order (`PAYMENTS_ORDER_EU`, `PAYMENTS_ORDER_<COUNTRY>`, `PAYMENTS_ORDER_DEFAULT`). Defaults keep M3's preference with Infini last: EU → Mollie, Stripe, Infini; elsewhere → Stripe, PayPal, Infini. The M4 admin will store the same shape in the database so the owner can change it there. Switching a provider off only hides it for new payments; its webhooks still settle payments already started.
- **The client chooses at checkout.** The payment step lists the available options in the region's order with the first preselected, and the failed or cancelled payment page offers the same choice. A chosen provider is never swapped for another: if it is briefly down the client is told and can retry or choose another option. Automatic failover (at most once, technical errors only, never on declines) still applies when no choice is sent, e.g. API clients.
- **Crypto timing.** Infini's hosted page expires with the stock reservation (at most 45 minutes, at least 5). A payment confirmed after the order was cancelled is held for review like any other late payment; a partial payment that expires is logged for Client Care to refund.
- **Test mode cannot reach a public site.** When `SITE_URL` is a public https address, the web server and worker refuse to start with `PAYMENTS_TEST_MODE=true`, the test provider stays off regardless, and `npm run preflight` fails. Run the preflight with the target environment's variables before every staging or production release.
- **To confirm in the Infini sandbox** (the docs are ambiguous): whether `expires_in` is relative seconds (we send seconds), whether the webhook HMAC key is the "webhook secret" or the value labelled "webhook public key", whether successful responses are wrapped in `{code, data}` (both are handled), and the exact name of the order-created event (`order.create` vs `order.created`; we ignore it either way).

## 2026-12-19 — M4 admin

- **Staff sign-in is our own, on the M3 session table.** Email and password, then a TOTP code from an authenticator app (RFC 6238, SHA-1, 30 s, 6 digits, ±1 step), required for every account: a new account enrols by scanning a QR code before it can do anything. A code is accepted once (the last used step is stored). Admin sessions use their own cookie (`LE_ADMIN`, httpOnly, SameSite=Strict, ends with the browser), expire after **15 minutes idle** (the page also signs out after 15 quiet minutes) and after 12 hours at most. Refused logins and codes are rate-limited and audited.
- **New dependency `qrcode`** (MIT, no native code) draws the enrolment QR code as SVG on the server; the secret is also shown as text.
- **IP allowlist** (Settings → Admin access): single IPv4/IPv6 addresses or IPv4 ranges; empty means open (2FA still applies). It is checked on every admin page and API call. A save that would lock out the person making it is refused. Behind a proxy set `CLIENT_IP_HEADER` to the header that carries the client's address, or the allowlist sees the proxy; preflight warns when an allowlist is set without it.
- **Every admin write is validated (Zod), checked against the role matrix and audited** with the author, IP and a before/after diff. Writes also require a same-origin request. Client notes are audited as "changed" without their text.
- **Roles follow DESIGN.md §9.** Within orders, warehouse may start QC, upload and send QC photographs, pack, ship and mark delivered; cancelling, refunds, price changes and review are for ops, manager and owner. Support reads orders and edits clients.
- **QC photographs before dispatch.** Photographs are uploaded per piece (JPEG, PNG or WebP up to 20 MB, checked by content), sent to the client by email, and shown on their order page with an Approve button (the signed order link). Packing waits for that approval unless staff give a reason (e.g. approved by phone). Photographs stay hidden from the client until sent.
- **Split shipments.** A shipment can carry some of the pieces; the order stays packed (fulfilment "partial") until the last piece ships, and the client gets one email per shipment.
- **Refunds go through the PSP from the admin** for Stripe, PayPal and Mollie (with an idempotency key). The amount is reserved on the payment first, so two refunds cannot overlap, and released if the PSP refuses. Infini has no refund call in our integration: staff refund in Infini's dashboard and confirm here to record it. A full refund moves the order to refunded; restocking is a separate tick-box.
- **Price changes only before payment** (discount and shipping; the total follows the database check). Open payment sessions are closed, and a payment confirmed at an old amount now goes to review instead of confirming the order.
- **Payment settings saved in the admin win over the environment.** The owner switches providers and orders regions under Settings → Payments; "Use environment defaults" forgets the saved settings. Saved settings are cached for 10 seconds per process. Keys stay in environment variables; the admin only shows whether each is set.
- **CSV.** Products: one row per variant, matched by slug and SKU; clients: one row per client, matched by email. Import never deletes, runs as a dry run first (same code path, rolled back), and is all-or-nothing. Exporting and importing the same file changes nothing (tested). Marketing consent is exported but never imported. Orders are export-only. Cells that would run as spreadsheet formulas are prefixed with `'` and restored on import.
- **Image storage.** Cloudflare R2 when `R2_*` is set (signed with SigV4, no SDK); otherwise local disk (`MEDIA_DIR`, a compose volume) served from `/api/media/files/…`. QC photograph URLs are unguessable but not private; move them behind signed URLs if that is ever needed.
- **The admin is English only** (staff tool); emails to clients stay English as in M3, the client-facing QC approval is in all six shop languages.
- **Seed.** Products that already exist are no longer overwritten on reseed, so admin edits survive deploys (`SEED_RESET=true` restores the seed locally). The `dev` profile adds one staff account per role with a published password and is refused on a public site; on staging and production the first owner is created with `npm run staff:create`.

## 2026-12-19 — M5 CRM, Client Care, appointments, automation

- **Leads have six stages**: new, contacted, qualified, proposal, won, lost (DESIGN.md listed five; "qualified" separates a real enquiry from a first contact). The kanban moves cards by drag and drop or by a stage menu on each card (keyboard and touch).
- **Segments are rule trees** (AND/OR groups, three levels deep) over client fields, order history, RFM segment and consent, compiled to a Prisma `where`. Membership is computed when used (preview, campaign send, automation), not stored, except for **static** segments, whose members are added by hand.
- **RFM and lifetime value are recalculated daily** (03:00 UTC): LTV in USD at the stored rates, net of refunds; `orderCount` leaves out refunded orders. RFM uses fixed thresholds tuned to a house where a client buys a few times a year (champion, loyal, new, at risk, hibernating), not quintiles, which would be noisy on a small client base.
- **Campaigns** are built from blocks (heading, text, image, product, button, divider), previewed in a sandboxed frame, test-sent, then sent now or scheduled. They go only to clients with newsletter consent, through the queue (one dispatch job a minute). Opens use a pixel, clicks a signed redirect; an order within **7 days after a click** is attributed to the campaign.
- **Unsubscribe is POST only.** Links open a page with a button; mail carries `List-Unsubscribe` and `List-Unsubscribe-Post: List-Unsubscribe=One-Click` (RFC 8058), so mail providers unsubscribe in one click without link scanners doing it by accident. Unsubscribing writes a consent record.
- **Signed links instead of stored keys.** Unsubscribe, tracking, appointment and Client Care message links carry an HMAC (`APP_SECRET`); nothing secret is stored per link.
- **Client Care tickets** come from the contact form, inbound email and WhatsApp. SLA by priority (urgent 1 h, high 4 h, normal 24 h, low 48 h) in **calendar hours**; overdue tickets escalate in two steps (priority raised one level with a system note; one SLA period later, owners and managers are emailed). Macros fill `{{first_name|fallback}}`, `{{order_number}}` and similar. Internal notes are never sent.
- **Inbound email** accepts a generic JSON shape that Postmark's inbound webhook also matches, at `/api/v1/inbound/email`, authenticated by `Authorization: Bearer INBOUND_EMAIL_SECRET`. Replies thread by the ticket number in the subject.
- **WhatsApp** uses the Meta Cloud API (`WHATSAPP_*`): webhook verification, signature check with the app secret, and replies inside the 24-hour window. Not tested against a live Meta account.
- **Appointments**: weekly availability per weekday plus closed dates, slots in the boutique's time zone and shown in the client's. Booking needs no account; the client manages it from a signed link (move, cancel, add to calendar as `.ics`). Staff confirm (with a video link when remote), move, cancel and record the outcome; one reminder goes within the 24 hours before.
- **Automations** run on events (account created, bag left, order delivered, appointment completed, low review, return approved) with rule conditions checked again after an optional delay, and up to five actions; each automation runs at most once per subject (an order, a bag, an appointment). **Seeded automations are disabled**; the owner switches them on.
- **Abandoned-bag emails** go only to signed-in clients with marketing consent, 4 hours and 48 hours after the bag last changed (two emails at most), stop once the client orders or empties the bag, and carry no discount (luxury positioning).
- **Newsletter confirmations create a client row** (without an account) so consent, segments and campaigns work for subscribers.
- **Lifecycle and automation emails are English**, like the M3 emails; campaign content is whatever the author writes.
- **Email images** in seeded content may be SVG placeholders; some mail apps do not show SVG, so real campaigns should use JPEG or PNG.
- **Client Care moved to `/client-care`** (contact form, booking, aftercare); old links were updated.
- **Not yet emitted:** `review.low_rating` and `return.approved` triggers exist but nothing fires them until review moderation and returns are built (M6 or later). The review-request email links to the order page, which has no review form yet.
- **Seed.** Macros, segments, availability and (disabled) automations are seeded on every profile, creating only what is missing. Sample leads and tickets are dev only, on `sample.client*@example.com`. The seed reads defaults from a module with no database imports (`modules/crm/defaults.ts`).

## 2026-12-20 — M6 performance, SEO, security, accessibility, backups

- **Catalogue pages are ISR.** Home, product and journal pages are rendered on first visit and cached 300 s (`generateStaticParams` returns `[]`, so the image build needs no database), then dropped at once when the catalogue changes (`revalidateCatalogPages`). Stale copies are served for at most an hour while refreshing (`expireTime: 3600`). The product page no longer reads `?colour=`; the browser applies it after hydration. Collection listings stay dynamic (filters are query parameters) and rely on the Redis read-through cache. Stock shown on a cached page can lag up to 5 minutes; the bag and checkout always check live stock.
- **Prices depend on the visitor, not the page.** Currency and delivery country come from cookies read in the browser, so cached pages are identical for everyone. Country names are filled in after hydration because Node's and the browser's Intl data differ (this was a hydration error that cost about 300 ms of blocking time on every page).
- **EU prices include VAT for the delivery country** (owner's choice, 2026-12-20). The country comes from a CDN country header, else the language (de→DE, fr→FR…), else is unknown (net prices with a "duties and taxes at checkout" note); the footer lets the visitor change it. Checkout shows gross line prices for EU deliveries with a "VAT included" line.
- **JavaScript budget.** Largest first load is 145 kB gzip (product page), against 180 kB. The listing URL helpers moved out of the zod module, which had put the validator in the browser bundle (collections went from 168 to 142 kB).
- **Lighthouse (mobile, simulated slow 4G) on the production build:** home 99/100/100/100, product 99/100/100/100, collections 98/100/100/100, terms 97/100/100/92. Terms' SEO "canonical" finding is a local artefact: the canonical points to SITE_URL (https) while the test ran on localhost. LCP is 1.9–2.4 s on Lighthouse's slow-4G profile (1.6 Mbit/s, 150 ms RTT), which is slower than typical 4G; real-user LCP should be read from field data after launch.
- **Content pages are Markdown in the repository** (`src/content/pages`), not the CMS Page table: legal text should change through review, with history. English only for now; other languages show the English text with a note. **The legal texts are drafts** and need review by counsel; the company identity comes from `LEGAL_*` variables and shows "[to be provided]" until set.
- **Passwords use Argon2id** (`@node-rs/argon2`, MIT, prebuilt binaries, no build tools; OWASP parameters m=19 MiB, t=2, p=1). Old scrypt hashes still verify and are rehashed at the next sign-in.
- **Turnstile** guards sign-up, magic links, newsletter, contact, booking and restock alerts. It is off when no keys are set (local, tests) and **fails open if Cloudflare cannot be reached**, so an outage there does not close the shop; rate limits still apply.
- **CSP keeps `'unsafe-inline'` for scripts.** Nonces would force every page to render per request and end ISR caching. Everything else is locked down (no plugins, no framing, forms only to us, scripts only from us and Turnstile). `upgrade-insecure-requests` is left out so local http works; HSTS does the job in production.
- **Uploads** accept JPEG, PNG, WebP and MP4 up to 20 MB, checked by content, not by name. MP4 is allowed for product media only (QC photographs stay images).
- **Sentry without the SDK.** Errors go to Sentry's envelope API from a small module (front and back end, request id attached, secrets scrubbed). The browser SDK would add tens of kilobytes to every page and wrap the build; it can replace this module later without other changes.
- **Payment failure alert**: every 15 minutes, if more than 25 % of the last hour's payments failed (at least 10 attempts, test provider excluded), owners and managers are emailed, at most every 2 hours.
- **Privacy.** Clients download their data from their account; staff with the new `privacy` area (managers, owner) export or erase a client. Erasure anonymises rather than deletes where records must stay (orders are kept 10 years for tax law); resolved tickets are anonymised after 3 years.
- **Backups.** Daily `pg_dump` (custom format) with a manifest (checksum, row counts), kept 30 days locally and copied to R2 when configured; R2 expiry is a bucket lifecycle rule. Point-in-time recovery between dumps comes from RDS automated backups kept 30 days (see Hosting). The restore drill restores into a throwaway database and checks counts, migrations and order totals; it runs quarterly in GitHub Actions. Verified locally on 2026-12-20; the R2 upload is not yet tested against a real bucket (no credentials here).
- **Unauthenticated admin requests get 401, unauthorised ones 403.** §14 asks for 403; 401 for "not signed in" is kept because it tells the admin app to show the sign-in page. Either way nothing is returned.
- **Deferred:** a smaller runtime image (standalone output) is not done because the same image runs the worker and migrations; Next 16 (and soft navigation for listing filters) is left for a separate upgrade.

## Hosting (2026-12-21)

- **Vercel + AWS + Cloudflare, Frankfurt.** The owner already has Vercel Pro and chose these providers over Fly.io + Neon. Website on Vercel (`fra1`); the worker, Meilisearch and the daily backup on an AWS Lightsail instance (Docker); Postgres on AWS RDS 16 with 30-day automated backups; photographs and backups on Cloudflare R2; DNS, Turnstile and a Cloudflare Tunnel for search on Cloudflare. Setup in docs/deploy.md. Estimate about USD 120–155 a month for production and staging together.
- **Redis is Upstash via the Vercel Marketplace**, the one service outside the three: ElastiCache is reachable only inside an AWS VPC, and Vercel functions have no fixed addresses (a static IP is a paid add-on). Fixed plan in production because BullMQ polls constantly.
- **RDS has a public endpoint** for the same reason, protected by enforced TLS (`sslmode=require`, checked by preflight), a long random password and a user limited to its own database.
- **Uploads go from the browser to R2** with pre-signed PUT URLs under `staging/`, because Vercel functions accept at most 4.5 MB per request. The server reads each file back and applies the same byte checks before storing it under its final key; staging objects are deleted after use and by a one-day lifecycle rule. SigV4 signing is checked against botocore's output in the unit tests. CSV imports are capped at 4 MB.
- **Migrations run at build** (`MIGRATE_ON_BUILD=true`, production and staging only) and in the worker deploy; Prisma's advisory lock serialises them. Migrations stay additive first.
- **Staging is protected** with Vercel Deployment Protection; PSP webhooks pass with the automation bypass secret in the URL. Whether Infini accepts a query string in its webhook URL is still to be confirmed in its sandbox.

## Vercel-only beta (2026-12-26)

- **Internal testing on Vercel alone until after Lunar New Year.** The owner wants a beta now and no new accounts in this phase, so the AWS, Cloudflare and Upstash pieces wait. The database is a Neon project under the team's existing Neon Marketplace installation (pay as you go, about USD 1–5 a month for a beta). Setup in docs/deploy.md, "Vercel-only beta".
- **Redis is optional, decided by configuration.** On Vercel without `REDIS_URL`: the read-through cache is off, rate limits and alert cooldowns use a Postgres table (`rate_limits`, one upsert per hit, swept daily), emails send inline, campaigns send in batches of 100 per run, delayed automations wait for the sweep, and the search reindex is skipped (search reads the database). Everywhere else nothing changes.
- **Vercel Cron instead of the worker**, hourly and daily, so the serverless database can scale to zero; jobs are state-based, so cadence only adds delay. The routes require `CRON_SECRET` and answer 409 when Redis is configured, so they never double up with the worker.
- **Vercel Blob instead of R2** for beta photographs, through the server (4 MB per upload request, refused up front with a clear message). R2 stays the production choice.
- **The first owner is created at build** from `BOOTSTRAP_OWNER_EMAIL` / `BOOTSTRAP_OWNER_PASSWORD`, which the owner types into Vercel as sensitive variables, so no password passes through chat and nobody needs database access from outside. It runs only while no owner exists.
- **Preflight `--live` treats beta mode as an error**, so the launch still needs Redis, the worker, Meilisearch and R2.
