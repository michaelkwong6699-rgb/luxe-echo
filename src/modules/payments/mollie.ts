import { fromMinor, toMinor } from "@/lib/currency";
import { pspFetch } from "./http";
import { PaymentRejectedError, WebhookVerificationError, type CheckoutRequest, type PaymentProvider, type RefundRequest, type WebhookResult } from "./types";

/**
 * Mollie Payments API (hosted checkout: cards with 3-D Secure, iDEAL, Bancontact, SEPA and others
 * enabled on the Mollie profile). Mollie's webhook only carries the payment id, so its state is always
 * read back from the API with our key: a forged call can at most make us look up a real payment.
 * Test or live mode follows the key (test_… / live_…).
 */
const API = "https://api.mollie.com/v2";
const LOCALES: Record<string, string> = { en: "en_US", de: "de_DE", fr: "fr_FR", es: "es_ES", it: "it_IT", nl: "nl_NL" };

const auth = () => ({ Authorization: `Bearer ${process.env.MOLLIE_API_KEY}` });

/**
 * Mollie must be able to reach the webhook, so it is only sent for a public https site. A protected
 * Vercel preview or staging deployment lets the call through with its automation bypass secret, which
 * Vercel sets as VERCEL_AUTOMATION_BYPASS_SECRET once Protection Bypass for Automation is on.
 */
export function mollieWebhookUrl(siteUrl: string, env: Record<string, string | undefined> = process.env): string | undefined {
  try {
    const u = new URL(siteUrl);
    if (u.protocol !== "https:" || ["localhost", "127.0.0.1"].includes(u.hostname)) return undefined;
    const hook = new URL("/api/v1/webhooks/mollie", u.origin);
    const bypass = env.VERCEL_AUTOMATION_BYPASS_SECRET;
    if (bypass && env.VERCEL_ENV !== "production") hook.searchParams.set("x-vercel-protection-bypass", bypass);
    return hook.toString();
  } catch {
    return undefined;
  }
}

type MolliePayment = { id: string; status: string; amount: { currency: string; value: string }; metadata?: { order_id?: string } | null; _links?: { checkout?: { href: string } } };

export function outcomeFromPayment(p: MolliePayment): WebhookResult {
  const outcome = p.status === "paid" ? "paid" : p.status === "failed" || p.status === "canceled" ? "failed" : p.status === "expired" ? "expired" : "ignored";
  return {
    // Mollie calls the webhook once per status change, so id + status identifies the event.
    eventId: `${p.id}:${p.status}`,
    type: `payment.${p.status}`,
    outcome,
    providerRef: p.id,
    orderId: p.metadata?.order_id,
    amountMinor: toMinor(p.amount.value),
    currency: p.amount.currency,
    ...(outcome === "failed" && { failureCode: p.status }),
  };
}

async function getPayment(id: string) {
  return (await pspFetch(`${API}/payments/${encodeURIComponent(id)}`, { headers: auth() })) as MolliePayment;
}

export const mollie: PaymentProvider = {
  id: "mollie",
  configured: () => Boolean(process.env.MOLLIE_API_KEY),
  // Local methods follow what is switched on for the Mollie profile; these are the ones we expect.
  methods: (country) => (country === "NL" ? ["card", "ideal"] : country === "BE" ? ["card", "bancontact"] : ["card"]),

  async createSession(req: CheckoutRequest) {
    const webhookUrl = mollieWebhookUrl(req.successUrl);
    const p = (await pspFetch(`${API}/payments`, {
      method: "POST",
      headers: { ...auth(), "Content-Type": "application/json", "Idempotency-Key": `${req.orderId}-${req.attempt}` },
      body: JSON.stringify({
        amount: { currency: req.currency, value: fromMinor(req.amountMinor) },
        description: `Luxe Echo ${req.orderNumber}`,
        redirectUrl: req.successUrl,
        cancelUrl: req.cancelUrl,
        ...(webhookUrl && { webhookUrl }),
        locale: LOCALES[req.locale] ?? "en_US",
        metadata: { order_id: req.orderId, order_number: req.orderNumber },
      }),
    })) as MolliePayment;
    const href = p._links?.checkout?.href;
    if (!href) throw new PaymentRejectedError("Mollie returned no checkout link.", "no_checkout_link");
    return { provider: "mollie" as const, providerRef: p.id, redirectUrl: href };
  },

  async parseWebhook(rawBody: string): Promise<WebhookResult> {
    const id = new URLSearchParams(rawBody).get("id") ?? "";
    if (!/^tr_[A-Za-z0-9]+$/.test(id)) throw new WebhookVerificationError("not a mollie payment id");
    try {
      return outcomeFromPayment(await getPayment(id));
    } catch (err) {
      if (err instanceof PaymentRejectedError) throw new WebhookVerificationError(`unknown mollie payment ${id}`);
      throw err;
    }
  },

  async syncStatus(providerRef: string) {
    const r = outcomeFromPayment(await getPayment(providerRef));
    return { ...r, eventId: `sync:${r.eventId}` };
  },

  async refund(req: RefundRequest) {
    const r = (await pspFetch(`${API}/payments/${encodeURIComponent(req.providerRef)}/refunds`, {
      method: "POST",
      headers: { ...auth(), "Content-Type": "application/json", "Idempotency-Key": req.key },
      body: JSON.stringify({ amount: { currency: req.currency, value: fromMinor(req.amountMinor) } }),
    })) as { id: string };
    return { refundRef: r.id };
  },
};
