import { pspFetch } from "./http";
import { verifyTimestampedSignature } from "./signature";
import { WebhookVerificationError, type CheckoutRequest, type PaymentProvider, type RefundRequest, type WebhookResult } from "./types";

const API = "https://api.stripe.com/v1";
const STRIPE_LOCALES = new Set(["en", "de", "fr", "es", "it", "nl"]);

function form(params: Record<string, string | number | undefined>) {
  const f = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined) f.append(k, String(v));
  return f;
}

/**
 * Stripe Checkout (hosted payment page), so card data never touches our servers.
 * The statement descriptor `LUXEECHO` is set on the Stripe account (DESIGN.md §7.3.6).
 */
export const stripe: PaymentProvider = {
  id: "stripe",
  configured: () => Boolean(process.env.STRIPE_SECRET_KEY && process.env.STRIPE_WEBHOOK_SECRET),
  // Hosted Checkout shows Apple Pay and Google Pay on supported devices alongside cards.
  methods: () => ["card", "apple_pay", "google_pay"],

  async createSession(req: CheckoutRequest) {
    const body = form({
      mode: "payment",
      success_url: req.successUrl,
      cancel_url: req.cancelUrl,
      customer_email: req.email,
      client_reference_id: req.orderId,
      locale: STRIPE_LOCALES.has(req.locale) ? req.locale : "auto",
      expires_at: Math.floor(Date.now() / 1000) + 30 * 60,
      "metadata[order_id]": req.orderId,
      "metadata[order_number]": req.orderNumber,
      "payment_intent_data[metadata][order_id]": req.orderId,
      "line_items[0][quantity]": 1,
      "line_items[0][price_data][currency]": req.currency.toLowerCase(),
      "line_items[0][price_data][unit_amount]": req.amountMinor.toString(),
      "line_items[0][price_data][product_data][name]": `Luxe Echo — order ${req.orderNumber}`,
      "line_items[0][price_data][product_data][description]": req.description.slice(0, 500),
      ...(req.threeDS && { "payment_method_options[card][request_three_d_secure]": "any" }),
    });
    const res = (await pspFetch(`${API}/checkout/sessions`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${process.env.STRIPE_SECRET_KEY}`,
        "Content-Type": "application/x-www-form-urlencoded",
        "Idempotency-Key": `${req.orderId}:${req.attempt}`,
      },
      body,
    })) as { id: string; url: string };
    return { provider: "stripe" as const, providerRef: res.id, redirectUrl: res.url };
  },

  async parseWebhook(rawBody: string, headers: Headers): Promise<WebhookResult> {
    if (!verifyTimestampedSignature(headers.get("stripe-signature"), rawBody, process.env.STRIPE_WEBHOOK_SECRET ?? "")) {
      throw new WebhookVerificationError("invalid stripe signature");
    }
    const event = JSON.parse(rawBody) as { id: string; type: string; data: { object: Record<string, unknown> } };
    const obj = event.data.object;
    const base = { eventId: event.id, type: event.type };
    const session = () => ({
      providerRef: obj.id as string,
      orderId: (obj.metadata as Record<string, string> | undefined)?.order_id ?? (obj.client_reference_id as string | undefined),
      amountMinor: obj.amount_total != null ? BigInt(obj.amount_total as number) : undefined,
      currency: typeof obj.currency === "string" ? obj.currency.toUpperCase() : undefined,
    });
    switch (event.type) {
      case "checkout.session.completed":
        // Delayed methods (SEPA, bank redirects) complete as "unpaid" and settle via async_payment_* events.
        return { ...base, ...session(), outcome: obj.payment_status === "paid" ? "paid" : "ignored" };
      case "checkout.session.async_payment_succeeded":
        return { ...base, ...session(), outcome: "paid" };
      case "checkout.session.async_payment_failed":
        return { ...base, ...session(), outcome: "failed", failureCode: "async_payment_failed" };
      case "checkout.session.expired":
        return { ...base, ...session(), outcome: "expired" };
      default:
        return { ...base, outcome: "ignored" };
    }
  },

  async syncStatus(providerRef: string): Promise<WebhookResult> {
    const s = (await pspFetch(`${API}/checkout/sessions/${encodeURIComponent(providerRef)}`, {
      headers: { Authorization: `Bearer ${process.env.STRIPE_SECRET_KEY}` },
    })) as { id: string; status: string; payment_status: string; amount_total: number | null; currency: string | null; metadata?: Record<string, string>; client_reference_id?: string };
    const outcome = s.status === "complete" && s.payment_status === "paid" ? "paid" : s.status === "expired" ? "expired" : "ignored";
    return {
      eventId: `sync:${s.id}:${outcome}`,
      type: `sync.${s.status}`,
      outcome,
      providerRef: s.id,
      orderId: s.metadata?.order_id ?? s.client_reference_id,
      amountMinor: s.amount_total != null ? BigInt(s.amount_total) : undefined,
      currency: s.currency?.toUpperCase(),
    };
  },

  async refund(req: RefundRequest) {
    const auth = { Authorization: `Bearer ${process.env.STRIPE_SECRET_KEY}` };
    const s = (await pspFetch(`${API}/checkout/sessions/${encodeURIComponent(req.providerRef)}`, { headers: auth })) as { payment_intent: string | null };
    if (!s.payment_intent) throw new Error("This Checkout session has no payment to refund.");
    const r = (await pspFetch(`${API}/refunds`, {
      method: "POST",
      headers: { ...auth, "Content-Type": "application/x-www-form-urlencoded", "Idempotency-Key": req.key },
      body: form({ payment_intent: s.payment_intent, amount: req.amountMinor.toString() }),
    })) as { id: string };
    return { refundRef: r.id };
  },
};
