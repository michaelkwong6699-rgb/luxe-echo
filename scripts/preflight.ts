/**
 * Go-live check for staging and production. Run it with the target environment's variables:
 *   npm run preflight            sandbox keys are warnings (staging)
 *   npm run preflight -- --live  sandbox keys are errors (production)
 * Exits 1 when anything must be fixed before release.
 */
import { createPrivateKey } from "node:crypto";
import { isPublicSite } from "../src/lib/release-guard";
import { REAL_PROVIDERS, loadPaymentSettings, paymentSettingsSchema, providerOrder, type PaymentSettings } from "../src/modules/payments/config";
import { PROVIDERS } from "../src/modules/payments/router";
import { SHIPPING_COUNTRIES } from "../src/modules/checkout/regions";
import { SUPPORTED_CURRENCIES } from "../src/lib/currency";

const live = process.argv.includes("--live");
const env = process.env;
const errors: string[] = [];
const warnings: string[] = [];
const sandbox = (msg: string) => (live ? errors : warnings).push(msg);

// 1. The local test payment provider must be off.
if (env.PAYMENTS_TEST_MODE === "true") errors.push("PAYMENTS_TEST_MODE is true. Set it to false (or remove it).");
if (!isPublicSite(env.SITE_URL)) errors.push(`SITE_URL (${env.SITE_URL ?? "unset"}) is not a public https address.`);
if (!env.APP_SECRET || env.APP_SECRET.length < 32 || env.APP_SECRET.startsWith("change-me")) errors.push("APP_SECRET must be at least 32 random characters.");

// 1b. M6 go-live requirements (DESIGN.md §10): legal identity on every page, bot checks, error reporting, backups.
for (const k of ["LEGAL_ENTITY_NAME", "LEGAL_ADDRESS", "LEGAL_REPRESENTATIVE", "LEGAL_REGISTRATION", "LEGAL_VAT_ID"]) {
  if (!env[k]?.trim()) sandbox(`${k} is not set: the Imprint and legal pages show "[to be provided]".`);
}
if (!env.TURNSTILE_SITE_KEY || !env.TURNSTILE_SECRET_KEY) sandbox("Turnstile is off (TURNSTILE_SITE_KEY / TURNSTILE_SECRET_KEY): sign-up and contact forms have no bot check.");
if (!env.SENTRY_DSN) sandbox("SENTRY_DSN is not set: errors are only in the logs and nobody is alerted.");
if (!env.BACKUP_BUCKET) sandbox("BACKUP_BUCKET is not set: database backups stay on the server only (docs/operations.md).");

// 1c. Hosting (docs/deploy.md): Vercel functions have no lasting disk and accept at most 4.5 MB per request,
// so uploads must go to R2; the database is reached over the internet, so it must use TLS.
const r2Ready = ["R2_ACCOUNT_ID", "R2_ACCESS_KEY_ID", "R2_SECRET_ACCESS_KEY", "R2_BUCKET", "R2_PUBLIC_URL"].every((k) => env[k]?.trim());
// The Vercel-only beta may use Vercel Blob instead (uploads under 4 MB a request); production needs R2.
if (!r2Ready && env.BLOB_READ_WRITE_TOKEN && !live) warnings.push("Uploads go to Vercel Blob (beta): at most 4 MB per upload request. Set up R2 before launch (docs/deploy.md).");
else if (!r2Ready) (env.VERCEL || live ? errors : warnings).push("R2 is not fully configured (R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET, R2_PUBLIC_URL): product and QC photographs cannot be uploaded on Vercel.");
try {
  const db = env.DATABASE_URL ? new URL(env.DATABASE_URL) : null;
  const local = !db || ["localhost", "127.0.0.1", "postgres"].includes(db.hostname);
  if (!local && !["require", "verify-ca", "verify-full"].includes(db.searchParams.get("sslmode") ?? "")) errors.push("DATABASE_URL has no sslmode=require: the database is reached over the internet and must use TLS.");
} catch {
  errors.push("DATABASE_URL is not a valid URL.");
}
if (env.REDIS_URL && !/^rediss:\/\//.test(env.REDIS_URL) && !/^redis:\/\/(localhost|127\.0\.0\.1|redis)(:|\/|$)/.test(env.REDIS_URL)) errors.push("REDIS_URL must start with rediss:// (TLS) for a hosted Redis such as Upstash.");
// Without Redis (the Vercel-only beta) there is no worker and no Meilisearch: search reads the database.
if (env.VERCEL && !env.REDIS_URL) (live ? errors : warnings).push("REDIS_URL is not set: Vercel-only beta mode (no cache, rate limits in Postgres, hourly Vercel Cron instead of the worker, database search). Set up Redis and the worker before launch.");
else if (env.VERCEL && !/^https:\/\//.test(env.MEILI_HOST ?? "")) errors.push("MEILI_HOST must be the https address of the search server (the Cloudflare Tunnel host) on Vercel.");
if (env.VERCEL && !env.REDIS_URL && !env.CRON_SECRET) errors.push("CRON_SECRET is not set: without a worker, Vercel Cron runs the background jobs and needs it (docs/deploy.md).");

// 2. Payment settings parse. Settings saved in the admin take precedence over the environment.
const fromEnv = loadPaymentSettings(env);
errors.push(...fromEnv.problems);
let settings: PaymentSettings = fromEnv.settings;
let source = "environment";
let ipAllowlist: string[] = [];
if (env.DATABASE_URL) {
  try {
    const { db } = await import("../src/lib/db");
    const rows = await db.setting.findMany({ where: { key: { in: ["payments", "admin.security"] } } });
    const saved = rows.find((r) => r.key === "payments");
    if (saved) {
      const parsed = paymentSettingsSchema.safeParse(saved.value);
      if (parsed.success) {
        settings = parsed.data;
        source = "admin";
      } else errors.push("Payment settings saved in the admin are invalid. Open Settings → Payments and save them again.");
    }
    const devStaff = await db.staffUser.count({ where: { email: { endsWith: "@luxeecho.test" }, active: true } });
    if (devStaff) errors.push(`${devStaff} dev staff account(s) (@luxeecho.test) are active. They have a published password: deactivate them.`);
    ipAllowlist = ((rows.find((r) => r.key === "admin.security")?.value as { ipAllowlist?: string[] } | undefined)?.ipAllowlist) ?? [];
    await db.$disconnect();
  } catch (err) {
    warnings.push(`Could not read admin settings from the database (${String(err).slice(0, 120)}); checked the environment's payment settings only.`);
  }
} else warnings.push("DATABASE_URL is not set; payment settings saved in the admin were not checked.");
if (ipAllowlist.length && !env.CLIENT_IP_HEADER) {
  warnings.push("An admin IP allowlist is set but CLIENT_IP_HEADER is not: behind a proxy, set it to the header your proxy sets (for example cf-connecting-ip).");
}

// 3. Each provider: switched on, credentials present, live or sandbox.
const rows: string[] = [];
for (const id of REAL_PROVIDERS) {
  const p = PROVIDERS[id]!;
  const on = settings.enabled[id];
  const ready = p.configured();
  rows.push(`  ${id.padEnd(7)} ${on ? "on " : "off"}  ${ready ? "credentials set" : "no credentials"}`);
  if (!on || !ready) continue;
  if (id === "stripe" && !env.STRIPE_SECRET_KEY?.startsWith("sk_live_")) sandbox("Stripe uses a test key (sk_test_…).");
  if (id === "paypal" && env.PAYPAL_ENV !== "live") sandbox("PayPal is on its sandbox (PAYPAL_ENV is not live).");
  if (id === "mollie" && !env.MOLLIE_API_KEY?.startsWith("live_")) sandbox("Mollie uses a test key (test_…).");
  if (id === "infini") {
    if (env.INFINI_ENV !== "live") sandbox("Infini is on its sandbox (INFINI_ENV is not live).");
    try {
      const key = createPrivateKey((env.INFINI_PRIVATE_KEY ?? "").replace(/\\n/g, "\n"));
      if (key.asymmetricKeyType !== "ed25519") errors.push("INFINI_PRIVATE_KEY is not an Ed25519 key.");
    } catch {
      errors.push("INFINI_PRIVATE_KEY is not a readable PKCS#8 PEM private key.");
    }
  }
}

// 4. Every delivery country can pay in every currency with at least one provider.
const gaps: string[] = [];
for (const country of SHIPPING_COUNTRIES) {
  for (const currency of SUPPORTED_CURRENCIES) {
    const usable = providerOrder(country, settings).filter((id) => {
      const p = PROVIDERS[id]!;
      return p.configured() && (p.supportsCurrency?.(currency) ?? true) && p.methods(country).length > 0;
    });
    if (!usable.length) gaps.push(`${country}/${currency}`);
  }
}
if (gaps.length) errors.push(`No payment provider for: ${gaps.join(", ")}.`);

console.log(`Payment providers (settings from the ${source}):\n` + rows.join("\n"));
for (const [region, ids] of Object.entries(settings.order)) console.log(`  order ${region === "*" ? "DEFAULT" : region}: ${ids.join(", ")}`);
for (const w of warnings) console.log(`warning: ${w}`);
for (const e of errors) console.log(`error: ${e}`);
console.log(errors.length ? `\nPreflight failed (${errors.length} to fix).` : "\nPreflight passed.");
process.exit(errors.length ? 1 : 0);
