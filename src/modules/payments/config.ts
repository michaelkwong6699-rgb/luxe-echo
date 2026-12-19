import { isEU, type ProviderId } from "../checkout/regions";

/**
 * Payment settings: which providers are switched on and, per region, the order in which they are
 * offered at checkout (the first one is preselected). Until the M4 admin stores these in the database,
 * they come from environment variables layered over the defaults below:
 *
 *   PAYMENTS_STRIPE_ENABLED=false             switch one provider off (stripe, paypal, mollie, infini)
 *   PAYMENTS_ORDER_EU=mollie,stripe,infini    order for EU billing countries
 *   PAYMENTS_ORDER_US=stripe,infini,paypal    order for one country (any ISO code: US, GB, CH, JP…)
 *   PAYMENTS_ORDER_DEFAULT=stripe,paypal      order everywhere else
 *
 * A provider only appears when it is enabled, listed for the region, has credentials, and supports the
 * order's currency. Leaving a provider out of a region's list hides it there. Webhooks for providers that
 * are switched off are still processed, so payments already started can settle.
 */
export type RealProviderId = Exclude<ProviderId, "test">;
export const REAL_PROVIDERS: readonly RealProviderId[] = ["stripe", "paypal", "mollie", "infini"];

export interface PaymentSettings {
  enabled: Record<RealProviderId, boolean>;
  /** Keys: an ISO country code, "EU", or "*" (everywhere else). */
  order: Record<string, RealProviderId[]>;
}

export const DEFAULT_PAYMENT_SETTINGS: PaymentSettings = {
  enabled: { stripe: true, paypal: true, mollie: true, infini: true },
  order: {
    EU: ["mollie", "stripe", "infini"],
    "*": ["stripe", "paypal", "infini"],
  },
};

const isProvider = (v: string): v is RealProviderId => (REAL_PROVIDERS as readonly string[]).includes(v);

/** Reads settings from the environment. Invalid entries are reported and the default is kept for them. */
export function loadPaymentSettings(env: Record<string, string | undefined> = process.env): { settings: PaymentSettings; problems: string[] } {
  const problems: string[] = [];
  const enabled = { ...DEFAULT_PAYMENT_SETTINGS.enabled };
  const order: Record<string, RealProviderId[]> = Object.fromEntries(Object.entries(DEFAULT_PAYMENT_SETTINGS.order).map(([k, v]) => [k, [...v]]));

  for (const id of REAL_PROVIDERS) {
    const raw = env[`PAYMENTS_${id.toUpperCase()}_ENABLED`]?.trim().toLowerCase();
    if (raw === undefined || raw === "") continue;
    if (raw === "true" || raw === "false") enabled[id] = raw === "true";
    else problems.push(`PAYMENTS_${id.toUpperCase()}_ENABLED must be true or false (got "${raw}").`);
  }

  for (const [name, value] of Object.entries(env)) {
    const m = /^PAYMENTS_ORDER_([A-Z]{2}|EU|DEFAULT)$/.exec(name);
    if (!m) {
      if (name.startsWith("PAYMENTS_ORDER_")) problems.push(`${name}: use a two-letter country code, EU or DEFAULT.`);
      continue;
    }
    if (value === undefined || value.trim() === "") continue;
    const ids = value.split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
    const unknown = ids.filter((id) => !isProvider(id));
    if (unknown.length) {
      problems.push(`${name}: unknown provider ${unknown.join(", ")} (use ${REAL_PROVIDERS.join(", ")}).`);
      continue;
    }
    order[m[1] === "DEFAULT" ? "*" : m[1]!] = [...new Set(ids as RealProviderId[])];
  }
  return { settings: { enabled, order }, problems };
}

/** The region's provider order, with switched-off providers removed. */
export function providerOrder(country: string, settings: PaymentSettings): RealProviderId[] {
  const list = settings.order[country] ?? (isEU(country) ? settings.order.EU : undefined) ?? settings.order["*"] ?? [];
  return list.filter((id) => settings.enabled[id]);
}
