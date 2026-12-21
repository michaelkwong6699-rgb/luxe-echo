import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { paypal } from "./paypal";
import { mollie, mollieWebhookUrl } from "./mollie";
import { stripe } from "./stripe";
import { WebhookVerificationError } from "./types";

const req = {
  orderId: "ord_1", country: "DE", orderNumber: "LE-2612-0001", email: "client@example.com", currency: "EUR", amountMinor: 384000n,
  description: "Cadence Tote", threeDS: true, locale: "de", successUrl: "https://shop.example/de/checkout/success?order=LE-2612-0001&key=k",
  cancelUrl: "https://shop.example/de/checkout?cancelled=1", attempt: 1,
};

type Call = { url: string; init: RequestInit };
let calls: Call[];
function respond(...replies: [number, unknown][]) {
  calls = [];
  const queue = [...replies];
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => {
    calls.push({ url, init });
    const [status, body] = queue.shift() ?? [500, {}];
    return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
  }));
}
const json = (c: Call) => JSON.parse(String(c.init.body));
const header = (c: Call, k: string) => (c.init.headers as Record<string, string>)[k];
const TOKEN: [number, unknown] = [200, { access_token: "A21", expires_in: 32000 }];

beforeEach(() => {
  vi.stubEnv("PAYPAL_CLIENT_ID", "cid"); vi.stubEnv("PAYPAL_CLIENT_SECRET", "sec"); vi.stubEnv("PAYPAL_WEBHOOK_ID", "WH-1");
  vi.stubEnv("MOLLIE_API_KEY", "test_abc"); vi.stubEnv("STRIPE_SECRET_KEY", "sk_test_x"); vi.stubEnv("STRIPE_WEBHOOK_SECRET", "whsec_x");
});
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

describe("PayPal", () => {
  it("creates an order in the client's currency and returns the approval link", async () => {
    respond(TOKEN, [201, { id: "5O1", status: "PAYER_ACTION_REQUIRED", links: [{ rel: "payer-action", href: "https://www.sandbox.paypal.com/checkoutnow?token=5O1" }] }]);
    const s = await paypal.createSession(req);
    expect(s).toEqual({ provider: "paypal", providerRef: "5O1", redirectUrl: "https://www.sandbox.paypal.com/checkoutnow?token=5O1" });
    const order = calls.find((c) => c.url.endsWith("/v2/checkout/orders"))!;
    expect(order.url).toContain("api-m.sandbox.paypal.com");
    expect(header(order, "PayPal-Request-Id")).toBe("ord_1-1");
    expect(json(order).purchase_units[0]).toMatchObject({ custom_id: "ord_1", amount: { currency_code: "EUR", value: "3840.00" } });
    expect(json(order).payment_source.paypal.experience_context).toMatchObject({ locale: "de-DE", return_url: req.successUrl, cancel_url: req.cancelUrl });
  });

  it("captures an approved order on return and reports it paid", async () => {
    respond(
      [200, { id: "5O1", status: "APPROVED", purchase_units: [{ custom_id: "ord_1" }] }],
      [201, { id: "5O1", status: "COMPLETED", purchase_units: [{ custom_id: "ord_1", payments: { captures: [{ id: "C1", status: "COMPLETED", amount: { currency_code: "EUR", value: "3840.00" } }] } }] }],
    );
    const r = await paypal.syncStatus!("5O1");
    expect(r).toMatchObject({ outcome: "paid", providerRef: "5O1", orderId: "ord_1", amountMinor: 384000n, currency: "EUR" });
    const capture = calls.find((c) => c.url.endsWith("/capture"))!;
    expect(header(capture, "PayPal-Request-Id")).toBe("capture-5O1");
  });

  it("treats a declined funding source at capture as a failed payment", async () => {
    respond(
      [200, { id: "5O1", status: "APPROVED", purchase_units: [{ custom_id: "ord_1" }] }],
      [422, { name: "UNPROCESSABLE_ENTITY", details: [{ issue: "INSTRUMENT_DECLINED" }] }],
    );
    await expect(paypal.syncStatus!("5O1")).resolves.toMatchObject({ outcome: "failed" });
  });

  it("only accepts webhooks PayPal itself verifies", async () => {
    const event = JSON.stringify({ id: "WH-EV-1", event_type: "PAYMENT.CAPTURE.COMPLETED", resource: { id: "C1", custom_id: "ord_1", amount: { currency_code: "EUR", value: "3840.00" }, supplementary_data: { related_ids: { order_id: "5O1" } } } });
    const headers = new Headers({ "paypal-transmission-sig": "sig", "paypal-transmission-time": new Date().toISOString(), "paypal-transmission-id": "t1", "paypal-auth-algo": "SHA256withRSA", "paypal-cert-url": "https://api.paypal.com/cert" });

    respond([200, { verification_status: "SUCCESS" }]);
    await expect(paypal.parseWebhook(event, headers)).resolves.toMatchObject({ eventId: "WH-EV-1", outcome: "paid", providerRef: "5O1", amountMinor: 384000n });
    const verify = calls.find((c) => c.url.endsWith("/verify-webhook-signature"))!;
    expect(String(verify.init.body)).toContain(`"webhook_event":${event}`);
    expect(json(verify).webhook_id).toBe("WH-1");

    respond([200, { verification_status: "FAILURE" }]);
    await expect(paypal.parseWebhook(event, headers)).rejects.toBeInstanceOf(WebhookVerificationError);

    const stale = new Headers(headers); stale.set("paypal-transmission-time", new Date(Date.now() - 10 * 60_000).toISOString());
    await expect(paypal.parseWebhook(event, stale)).rejects.toBeInstanceOf(WebhookVerificationError);
  });
});

describe("Mollie", () => {
  it("creates a payment with the exact amount and only sends a webhook URL Mollie can reach", async () => {
    respond([201, { id: "tr_abc", status: "open", amount: { currency: "EUR", value: "3840.00" }, _links: { checkout: { href: "https://www.mollie.com/checkout/tr_abc" } } }]);
    const s = await mollie.createSession(req);
    expect(s).toEqual({ provider: "mollie", providerRef: "tr_abc", redirectUrl: "https://www.mollie.com/checkout/tr_abc" });
    expect(json(calls[0]!)).toMatchObject({ amount: { currency: "EUR", value: "3840.00" }, locale: "de_DE", metadata: { order_id: "ord_1" }, webhookUrl: "https://shop.example/api/v1/webhooks/mollie" });
    expect(header(calls[0]!, "Idempotency-Key")).toBe("ord_1-1");
    expect(mollieWebhookUrl("http://localhost:3000/en/checkout/success")).toBeUndefined();
    expect(mollieWebhookUrl("https://staging.luxeecho.com/en/checkout/success", {})).toBe("https://staging.luxeecho.com/api/v1/webhooks/mollie");
    // A protected Vercel staging deployment: the webhook carries the automation bypass secret.
    expect(mollieWebhookUrl("https://staging.luxeecho.com/en/checkout/success", { VERCEL_ENV: "preview", VERCEL_AUTOMATION_BYPASS_SECRET: "byp4ss" })).toBe("https://staging.luxeecho.com/api/v1/webhooks/mollie?x-vercel-protection-bypass=byp4ss");
    // Never on production, which is not protected.
    expect(mollieWebhookUrl("https://luxeecho.com/en/checkout/success", { VERCEL_ENV: "production", VERCEL_AUTOMATION_BYPASS_SECRET: "byp4ss" })).toBe("https://luxeecho.com/api/v1/webhooks/mollie");
  });

  it("reads the payment back from Mollie instead of trusting the webhook body", async () => {
    respond([200, { id: "tr_abc", status: "paid", amount: { currency: "EUR", value: "3840.00" }, metadata: { order_id: "ord_1" } }]);
    await expect(mollie.parseWebhook("id=tr_abc", new Headers())).resolves.toMatchObject({ eventId: "tr_abc:paid", outcome: "paid", orderId: "ord_1", amountMinor: 384000n });
    expect(calls[0]!.url).toBe("https://api.mollie.com/v2/payments/tr_abc");

    respond([404, { status: 404, title: "Not Found", detail: "No payment exists with token tr_nope." }]);
    await expect(mollie.parseWebhook("id=tr_nope", new Headers())).rejects.toBeInstanceOf(WebhookVerificationError);
    await expect(mollie.parseWebhook("id=../admin", new Headers())).rejects.toBeInstanceOf(WebhookVerificationError);
  });

  it("maps cancelled and expired payments", async () => {
    respond([200, { id: "tr_c", status: "canceled", amount: { currency: "EUR", value: "1.00" } }]);
    await expect(mollie.syncStatus!("tr_c")).resolves.toMatchObject({ outcome: "failed", failureCode: "canceled" });
    respond([200, { id: "tr_e", status: "expired", amount: { currency: "EUR", value: "1.00" } }]);
    await expect(mollie.syncStatus!("tr_e")).resolves.toMatchObject({ outcome: "expired" });
  });
});

describe("Stripe status check", () => {
  it("reports a completed, paid session as paid", async () => {
    respond([200, { id: "cs_1", status: "complete", payment_status: "paid", amount_total: 384000, currency: "eur", metadata: { order_id: "ord_1" } }]);
    await expect(stripe.syncStatus!("cs_1")).resolves.toMatchObject({ outcome: "paid", amountMinor: 384000n, currency: "EUR", orderId: "ord_1" });
  });
});
