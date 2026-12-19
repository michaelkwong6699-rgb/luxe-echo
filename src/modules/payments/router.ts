import { logger } from "@/lib/logger";
import type { ProviderId } from "../checkout/regions";
import { readSetting, SETTING_KEYS } from "../settings/service";
import { loadPaymentSettings, paymentSettingsSchema, providerOrder, type PaymentSettings } from "./config";
import { stripe } from "./stripe";
import { paypal } from "./paypal";
import { mollie } from "./mollie";
import { infini } from "./infini";
import { testProvider } from "./test-provider";
import {
  PaymentMethodUnavailableError,
  TechnicalPaymentError,
  type CheckoutRequest,
  type PaymentOption,
  type PaymentProvider,
  type PaymentSession,
} from "./types";

export const PROVIDERS: Partial<Record<ProviderId, PaymentProvider>> = { stripe, paypal, mollie, infini, test: testProvider };

export function getProvider(id: string): PaymentProvider | undefined {
  return PROVIDERS[id as ProviderId];
}

let reported = "";
/** Settings from the environment; configuration problems are logged once (and fail `npm run preflight`). */
export function envPaymentSettings(): PaymentSettings {
  const { settings, problems } = loadPaymentSettings();
  const key = problems.join("|");
  if (key && key !== reported) logger.error("payments.config_invalid", { problems });
  reported = key;
  return settings;
}

/** The settings checkout uses: those saved in the admin, else the environment's. */
export async function currentPaymentSettings(): Promise<{ settings: PaymentSettings; source: "admin" | "environment" }> {
  const saved = await readSetting(SETTING_KEYS.payments, paymentSettingsSchema);
  return saved ? { settings: saved, source: "admin" } : { settings: envPaymentSettings(), source: "environment" };
}

/**
 * Providers offered for a billing country and currency, in the region's configured order. The local
 * test provider is used only when no real provider is available.
 */
export function providersFor(country: string, currency: string, registry: typeof PROVIDERS, settings: PaymentSettings): PaymentProvider[] {
  const usable = (p: PaymentProvider | undefined): p is PaymentProvider =>
    !!p && p.configured() && (p.supportsCurrency?.(currency) ?? true) && p.methods(country).length > 0;
  const real = providerOrder(country, settings).map((id) => registry[id]).filter(usable);
  if (real.length) return real;
  return usable(registry.test) ? [registry.test] : [];
}

/** What checkout shows: each available provider with the methods its hosted page offers there. */
export function paymentOptions(country: string, currency: string, registry: typeof PROVIDERS, settings: PaymentSettings): PaymentOption[] {
  return providersFor(country, currency, registry, settings).map((p) => ({ provider: p.id, methods: p.methods(country) }));
}

/**
 * Creates a hosted payment session.
 * - When the client picked a provider, only that provider is used: a technical failure is reported so
 *   they can try again or pick another method, never silently moved to a different one.
 * - Otherwise the region's first provider is used, failing over at most once and only for technical
 *   failures (DESIGN.md §7.3.2). Rejections always propagate.
 */
export async function createPaymentSession(
  req: CheckoutRequest,
  opts: { provider?: ProviderId } = {},
  registry = PROVIDERS,
  settings?: PaymentSettings,
): Promise<PaymentSession> {
  const available = providersFor(req.country, req.currency, registry, settings ?? (await currentPaymentSettings()).settings);
  if (opts.provider) {
    const chosen = available.find((p) => p.id === opts.provider);
    if (!chosen) throw new PaymentMethodUnavailableError(`${opts.provider} is not available for ${req.country}/${req.currency}`);
    return chosen.createSession(req);
  }
  const candidates = available.slice(0, 2);
  if (!candidates.length) throw new TechnicalPaymentError("No payment provider is configured.");
  try {
    return await candidates[0]!.createSession(req);
  } catch (err) {
    const next = candidates[1];
    if (!(err instanceof TechnicalPaymentError) || !next) throw err;
    logger.warn("payment.failover", { orderId: req.orderId, from: candidates[0]!.id, to: next.id, reason: err.message });
    return next.createSession({ ...req, attempt: req.attempt + 1 });
  }
}
