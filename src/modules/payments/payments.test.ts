import { describe, expect, it, vi } from "vitest";
import { signTimestamped, verifyTimestampedSignature } from "./signature";
import { createPaymentSession, providersFor } from "./router";
import { PaymentRejectedError, TechnicalPaymentError, type PaymentProvider } from "./types";

vi.mock("@/lib/logger", () => ({ logger: { warn: vi.fn(), info: vi.fn(), error: vi.fn() } }));

const req = {
  orderId: "o1", orderNumber: "LE-1", email: "a@b.co", currency: "USD", amountMinor: 100n, description: "x",
  threeDS: false, locale: "en", successUrl: "http://x/s", cancelUrl: "http://x/c", attempt: 1,
};

function fake(id: "stripe" | "paypal" | "mollie", impl: () => Promise<never> | Promise<{ provider: typeof id; providerRef: string; redirectUrl: string }>): PaymentProvider {
  return { id, configured: () => true, createSession: vi.fn(impl), parseWebhook: vi.fn() };
}

describe("webhook signatures", () => {
  const secret = "whsec_test";
  it("accepts a fresh, correct signature", () => {
    const h = signTimestamped("{}", secret, 1000);
    expect(verifyTimestampedSignature(h, "{}", secret, 1100)).toBe(true);
  });
  it("rejects tampering, wrong secrets and replays older than five minutes", () => {
    const h = signTimestamped("{}", secret, 1000);
    expect(verifyTimestampedSignature(h, '{"a":1}', secret, 1000)).toBe(false);
    expect(verifyTimestampedSignature(h, "{}", "other", 1000)).toBe(false);
    expect(verifyTimestampedSignature(h, "{}", secret, 1301)).toBe(false);
    expect(verifyTimestampedSignature(null, "{}", secret, 1000)).toBe(false);
  });
});

describe("payment routing", () => {
  it("orders providers by region", () => {
    const registry = { stripe: fake("stripe", async () => ({ provider: "stripe", providerRef: "s", redirectUrl: "" })), paypal: fake("paypal", async () => ({ provider: "paypal", providerRef: "p", redirectUrl: "" })), mollie: fake("mollie", async () => ({ provider: "mollie", providerRef: "m", redirectUrl: "" })) };
    expect(providersFor("NL", registry).map((p) => p.id)).toEqual(["mollie", "stripe"]);
    expect(providersFor("US", registry).map((p) => p.id)).toEqual(["stripe", "paypal"]);
  });

  it("fails over once on a technical error", async () => {
    const registry = {
      stripe: fake("stripe", async () => { throw new TechnicalPaymentError("timeout"); }),
      paypal: fake("paypal", async () => ({ provider: "paypal", providerRef: "p1", redirectUrl: "u" })),
    };
    await expect(createPaymentSession(req, "US", registry)).resolves.toMatchObject({ provider: "paypal" });
  });

  it("never fails over when the provider rejects", async () => {
    const registry = {
      stripe: fake("stripe", async () => { throw new PaymentRejectedError("declined", "card_declined"); }),
      paypal: fake("paypal", async () => ({ provider: "paypal", providerRef: "p1", redirectUrl: "u" })),
    };
    await expect(createPaymentSession(req, "US", registry)).rejects.toBeInstanceOf(PaymentRejectedError);
    expect(registry.paypal.createSession).not.toHaveBeenCalled();
  });

  it("does not try a third provider", async () => {
    const boom = async () => { throw new TechnicalPaymentError("down"); };
    const registry = { mollie: fake("mollie", boom), stripe: fake("stripe", boom) };
    await expect(createPaymentSession(req, "DE", registry)).rejects.toBeInstanceOf(TechnicalPaymentError);
  });
});
