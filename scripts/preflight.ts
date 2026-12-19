/**
 * Go-live check for staging and production. Run it with the target environment's variables:
 *   npm run preflight            sandbox keys are warnings (staging)
 *   npm run preflight -- --live  sandbox keys are errors (production)
 * Exits 1 when anything must be fixed before release.
 */
import { createPrivateKey } from "node:crypto";
import { isPublicSite } from "../src/lib/release-guard";
import { REAL_PROVIDERS, loadPaymentSettings, providerOrder } from "../src/modules/payments/config";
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

// 2. Payment settings parse.
const { settings, problems } = loadPaymentSettings(env);
errors.push(...problems);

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

console.log("Payment providers:\n" + rows.join("\n"));
for (const [region, ids] of Object.entries(settings.order)) console.log(`  order ${region === "*" ? "DEFAULT" : region}: ${ids.join(", ")}`);
for (const w of warnings) console.log(`warning: ${w}`);
for (const e of errors) console.log(`error: ${e}`);
console.log(errors.length ? `\nPreflight failed (${errors.length} to fix).` : "\nPreflight passed.");
process.exit(errors.length ? 1 : 0);
