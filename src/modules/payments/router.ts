import { logger } from "@/lib/logger";
import { providerPreference, type ProviderId } from "../checkout/regions";
import { stripe } from "./stripe";
import { paypal } from "./paypal";
import { mollie } from "./mollie";
import { testProvider } from "./test-provider";
import { TechnicalPaymentError, type CheckoutRequest, type PaymentProvider, type PaymentSession } from "./types";

export const PROVIDERS: Partial<Record<ProviderId, PaymentProvider>> = { stripe, paypal, mollie, test: testProvider };

export function getProvider(id: string): PaymentProvider | undefined {
  return PROVIDERS[id as ProviderId];
}

/** Configured providers in the region's preferred order; the local test provider only when nothing real is configured. */
export function providersFor(country: string, registry = PROVIDERS): PaymentProvider[] {
  const real = providerPreference(country)
    .map((id) => registry[id])
    .filter((p): p is PaymentProvider => !!p && p.configured());
  if (real.length) return real;
  return registry.test?.configured() ? [registry.test] : [];
}

/**
 * Creates a hosted payment session. Fails over to the next provider at most once, and only for
 * technical failures (DESIGN.md §7.3.2). Rejections propagate so the client can choose what to do.
 */
export async function createPaymentSession(req: CheckoutRequest, country: string, registry = PROVIDERS): Promise<PaymentSession> {
  const candidates = providersFor(country, registry).slice(0, 2);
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
