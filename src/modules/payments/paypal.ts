import { fromMinor, toMinor } from "@/lib/currency";
import { pspFetch } from "./http";
import { PaymentRejectedError, WebhookVerificationError, type CheckoutRequest, type PaymentProvider, type RefundRequest, type WebhookResult } from "./types";

/**
 * PayPal Checkout (Orders v2, hosted approval page). The buyer approves on PayPal, then we capture:
 * on their return (syncStatus) or on the CHECKOUT.ORDER.APPROVED webhook, whichever comes first.
 * The capture carries a fixed PayPal-Request-Id, so doing it twice is harmless.
 */
const api = () => (process.env.PAYPAL_ENV === "live" ? "https://api-m.paypal.com" : "https://api-m.sandbox.paypal.com");
const LOCALES: Record<string, string> = { en: "en-US", de: "de-DE", fr: "fr-FR", es: "es-ES", it: "it-IT", nl: "nl-NL" };
const WEBHOOK_TOLERANCE_MS = 5 * 60_000;

let token: { value: string; expiresAt: number } | null = null;

async function accessToken() {
  if (token && token.expiresAt > Date.now() + 60_000) return token.value;
  const basic = Buffer.from(`${process.env.PAYPAL_CLIENT_ID}:${process.env.PAYPAL_CLIENT_SECRET}`).toString("base64");
  const res = (await pspFetch(`${api()}/v1/oauth2/token`, {
    method: "POST",
    headers: { Authorization: `Basic ${basic}`, "Content-Type": "application/x-www-form-urlencoded" },
    body: "grant_type=client_credentials",
  })) as { access_token: string; expires_in: number };
  token = { value: res.access_token, expiresAt: Date.now() + res.expires_in * 1000 };
  return token.value;
}

async function call(path: string, init: RequestInit & { requestId?: string } = {}) {
  const { requestId, ...rest } = init;
  return pspFetch(`${api()}${path}`, {
    ...rest,
    headers: {
      Authorization: `Bearer ${await accessToken()}`,
      "Content-Type": "application/json",
      Prefer: "return=representation",
      ...(requestId && { "PayPal-Request-Id": requestId }),
    },
  });
}

type Money = { currency_code: string; value: string };
type Capture = { id: string; status: string; amount: Money; custom_id?: string };
type PayPalOrder = {
  id: string;
  status: string;
  purchase_units?: { custom_id?: string; amount?: Money; payments?: { captures?: Capture[] } }[];
};

/** Maps a PayPal order (after any capture) to our payment outcome. */
export function outcomeFromOrder(o: PayPalOrder, eventId: string, type: string): WebhookResult {
  const unit = o.purchase_units?.[0];
  const capture = unit?.payments?.captures?.[0];
  const base = { eventId, type, providerRef: o.id, orderId: unit?.custom_id ?? capture?.custom_id };
  if (capture?.status === "COMPLETED") {
    return { ...base, outcome: "paid", amountMinor: toMinor(capture.amount.value), currency: capture.amount.currency_code };
  }
  if (capture?.status === "DECLINED" || capture?.status === "FAILED") return { ...base, outcome: "failed", failureCode: `capture_${capture.status.toLowerCase()}` };
  if (o.status === "VOIDED") return { ...base, outcome: "failed", failureCode: "order_voided" };
  return { ...base, outcome: "ignored" }; // CREATED / PAYER_ACTION_REQUIRED / capture PENDING: wait
}

async function captureIfApproved(orderRef: string): Promise<PayPalOrder> {
  let order = (await call(`/v2/checkout/orders/${encodeURIComponent(orderRef)}`)) as PayPalOrder;
  if (order.status !== "APPROVED") return order;
  try {
    order = (await call(`/v2/checkout/orders/${encodeURIComponent(orderRef)}/capture`, { method: "POST", body: "{}", requestId: `capture-${orderRef}` })) as PayPalOrder;
  } catch (err) {
    if (!(err instanceof PaymentRejectedError)) throw err;
    if (err.code === "ORDER_ALREADY_CAPTURED") return (await call(`/v2/checkout/orders/${encodeURIComponent(orderRef)}`)) as PayPalOrder;
    // INSTRUMENT_DECLINED and similar: the payer's funding source was refused. Shown as a failed payment.
    return { id: orderRef, status: "VOIDED", purchase_units: order.purchase_units };
  }
  return order;
}

export const paypal: PaymentProvider = {
  id: "paypal",
  configured: () => Boolean(process.env.PAYPAL_CLIENT_ID && process.env.PAYPAL_CLIENT_SECRET && process.env.PAYPAL_WEBHOOK_ID),
  methods: () => ["paypal"],

  async createSession(req: CheckoutRequest) {
    const order = (await call("/v2/checkout/orders", {
      method: "POST",
      requestId: `${req.orderId}-${req.attempt}`,
      body: JSON.stringify({
        intent: "CAPTURE",
        purchase_units: [{
          reference_id: req.orderNumber,
          custom_id: req.orderId,
          invoice_id: `${req.orderNumber}-${req.attempt}`,
          description: req.description.slice(0, 127),
          soft_descriptor: "LUXEECHO",
          amount: { currency_code: req.currency, value: fromMinor(req.amountMinor) },
        }],
        payment_source: {
          paypal: {
            email_address: req.email,
            experience_context: {
              brand_name: "LUXE ECHO",
              locale: LOCALES[req.locale] ?? "en-US",
              landing_page: "LOGIN",
              shipping_preference: "NO_SHIPPING", // the delivery address is collected and stored by us
              user_action: "PAY_NOW",
              return_url: req.successUrl,
              cancel_url: req.cancelUrl,
            },
          },
        },
      }),
    })) as PayPalOrder & { links?: { rel: string; href: string }[] };
    const approve = order.links?.find((l) => l.rel === "payer-action" || l.rel === "approve");
    if (!approve) throw new PaymentRejectedError("PayPal returned no approval link.", "no_approval_link");
    return { provider: "paypal" as const, providerRef: order.id, redirectUrl: approve.href };
  },

  async parseWebhook(rawBody: string, headers: Headers): Promise<WebhookResult> {
    const h = (k: string) => headers.get(k) ?? "";
    const sent = Date.parse(h("paypal-transmission-time"));
    if (!h("paypal-transmission-sig") || !Number.isFinite(sent) || Math.abs(Date.now() - sent) > WEBHOOK_TOLERANCE_MS) {
      throw new WebhookVerificationError("missing or stale paypal transmission");
    }
    // PayPal verifies the signature for us. The event is passed through byte for byte, as PayPal requires.
    const verify = `{"auth_algo":${JSON.stringify(h("paypal-auth-algo"))},"cert_url":${JSON.stringify(h("paypal-cert-url"))},"transmission_id":${JSON.stringify(h("paypal-transmission-id"))},"transmission_sig":${JSON.stringify(h("paypal-transmission-sig"))},"transmission_time":${JSON.stringify(h("paypal-transmission-time"))},"webhook_id":${JSON.stringify(process.env.PAYPAL_WEBHOOK_ID ?? "")},"webhook_event":${rawBody}}`;
    let status: string | undefined;
    try {
      status = ((await call("/v1/notifications/verify-webhook-signature", { method: "POST", body: verify })) as { verification_status?: string }).verification_status;
    } catch (err) {
      if (err instanceof PaymentRejectedError) throw new WebhookVerificationError(err.message);
      throw err; // technical: answer 500 so PayPal retries
    }
    if (status !== "SUCCESS") throw new WebhookVerificationError("paypal signature not verified");

    const event = JSON.parse(rawBody) as { id: string; event_type: string; resource: Record<string, unknown> };
    const r = event.resource;
    const base = { eventId: event.id, type: event.event_type };
    switch (event.event_type) {
      case "CHECKOUT.ORDER.APPROVED":
        return outcomeFromOrder(await captureIfApproved(r.id as string), event.id, event.event_type);
      case "PAYMENT.CAPTURE.COMPLETED":
      case "PAYMENT.CAPTURE.DENIED":
      case "PAYMENT.CAPTURE.DECLINED": {
        const amount = r.amount as Money | undefined;
        const related = (r.supplementary_data as { related_ids?: { order_id?: string } } | undefined)?.related_ids;
        const common = { ...base, providerRef: related?.order_id, orderId: r.custom_id as string | undefined };
        return event.event_type === "PAYMENT.CAPTURE.COMPLETED"
          ? { ...common, outcome: "paid", amountMinor: amount ? toMinor(amount.value) : undefined, currency: amount?.currency_code }
          : { ...common, outcome: "failed", failureCode: event.event_type.toLowerCase() };
      }
      case "CHECKOUT.PAYMENT-APPROVAL.REVERSED":
        return { ...base, providerRef: (r.order_id as string | undefined) ?? (r.id as string), outcome: "failed", failureCode: "approval_reversed" };
      default:
        return { ...base, outcome: "ignored" };
    }
  },

  async syncStatus(providerRef: string) {
    const order = await captureIfApproved(providerRef);
    const result = outcomeFromOrder(order, "", "sync");
    return { ...result, eventId: `sync:${providerRef}:${result.outcome}`, type: `sync.${order.status}` };
  },

  async refund(req: RefundRequest) {
    const order = (await call(`/v2/checkout/orders/${encodeURIComponent(req.providerRef)}`)) as PayPalOrder;
    const capture = order.purchase_units?.[0]?.payments?.captures?.find((c) => c.status === "COMPLETED" || c.status === "PARTIALLY_REFUNDED");
    if (!capture) throw new Error("This PayPal order has no completed capture to refund.");
    const r = (await call(`/v2/payments/captures/${encodeURIComponent(capture.id)}/refund`, {
      method: "POST",
      requestId: req.key,
      body: JSON.stringify({ amount: { value: fromMinor(req.amountMinor), currency_code: req.currency } }),
    })) as { id: string };
    return { refundRef: r.id };
  },
};
