import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mollie } from "./mollie";
import { paypal } from "./paypal";
import { stripe } from "./stripe";
import { infini } from "./infini";
import { paymentSettingsSchema } from "./config";
import { PaymentRejectedError } from "./types";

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
const header = (c: Call, k: string) => (c.init.headers as Record<string, string>)[k];

beforeEach(() => {
  vi.stubEnv("PAYPAL_CLIENT_ID", "cid"); vi.stubEnv("PAYPAL_CLIENT_SECRET", "sec");
  vi.stubEnv("MOLLIE_API_KEY", "test_abc"); vi.stubEnv("STRIPE_SECRET_KEY", "sk_test_x");
});
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

const req = { providerRef: "ref_1", amountMinor: 12050n, currency: "EUR", key: "refund-p1-0-12050" };

describe("refunds", () => {
  it("Stripe: finds the session's payment intent, then refunds the amount with an idempotency key", async () => {
    respond([200, { id: "cs_1", payment_intent: "pi_1" }], [200, { id: "re_1" }]);
    await expect(stripe.refund!({ ...req, providerRef: "cs_1" })).resolves.toEqual({ refundRef: "re_1" });
    expect(calls[1]!.url).toBe("https://api.stripe.com/v1/refunds");
    expect(String(calls[1]!.init.body)).toBe("payment_intent=pi_1&amount=12050");
    expect(header(calls[1]!, "Idempotency-Key")).toBe(req.key);
  });

  it("PayPal: refunds the completed capture of the order", async () => {
    respond([200, { access_token: "A21", expires_in: 32000 }], [200, { id: "5O1", status: "COMPLETED", purchase_units: [{ payments: { captures: [{ id: "CAP1", status: "COMPLETED", amount: { currency_code: "EUR", value: "120.50" } }] } }] }], [201, { id: "RF1", status: "COMPLETED" }]);
    await expect(paypal.refund!(req)).resolves.toEqual({ refundRef: "RF1" });
    const refund = calls.find((c) => c.url.includes("/refund"))!;
    expect(refund.url).toContain("/v2/payments/captures/CAP1/refund");
    expect(JSON.parse(String(refund.init.body))).toEqual({ amount: { value: "120.50", currency_code: "EUR" } });
    expect(header(refund, "PayPal-Request-Id")).toBe(req.key);
  });

  it("Mollie: posts the refund in the payment's currency", async () => {
    respond([201, { id: "re_m1" }]);
    await expect(mollie.refund!(req)).resolves.toEqual({ refundRef: "re_m1" });
    expect(calls[0]!.url).toBe("https://api.mollie.com/v2/payments/ref_1/refunds");
    expect(JSON.parse(String(calls[0]!.init.body))).toEqual({ amount: { currency: "EUR", value: "120.50" } });
  });

  it("a PSP refusal is a rejection the admin shows, not a technical error", async () => {
    respond([422, { title: "Unprocessable Entity", detail: "The amount is higher than the remaining amount" }]);
    await expect(mollie.refund!(req)).rejects.toBeInstanceOf(PaymentRejectedError);
  });

  it("Infini has no refund API here: refunds are made in its dashboard and recorded by hand", () => {
    expect(infini.refund).toBeUndefined();
  });
});

describe("payment settings saved in the admin", () => {
  const ok = { enabled: { stripe: true, paypal: false, mollie: true, infini: true }, order: { EU: ["mollie", "stripe"], US: ["infini", "stripe"], "*": ["stripe"] } };
  it("accepts countries, EU and the default", () => expect(paymentSettingsSchema.safeParse(ok).success).toBe(true));
  it("requires the default region", () => expect(paymentSettingsSchema.safeParse({ ...ok, order: { EU: ["mollie"] } }).success).toBe(false));
  it("rejects unknown providers, duplicates and bad region keys", () => {
    expect(paymentSettingsSchema.safeParse({ ...ok, order: { ...ok.order, "*": ["stripe", "stripe"] } }).success).toBe(false);
    expect(paymentSettingsSchema.safeParse({ ...ok, order: { ...ok.order, US: ["test"] } }).success).toBe(false);
    expect(paymentSettingsSchema.safeParse({ ...ok, order: { ...ok.order, usa: ["stripe"] } }).success).toBe(false);
  });
});
