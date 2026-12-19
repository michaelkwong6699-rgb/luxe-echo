import { describe, expect, it, vi } from "vitest";
import { signTimestamped, verifyTimestampedSignature } from "./signature";
import { createPaymentSession, paymentOptions, providersFor } from "./router";
import { DEFAULT_PAYMENT_SETTINGS, loadPaymentSettings, providerOrder } from "./config";
import { PaymentMethodUnavailableError, PaymentRejectedError, TechnicalPaymentError, type PaymentProvider } from "./types";

vi.mock("@/lib/logger", () => ({ logger: { warn: vi.fn(), info: vi.fn(), error: vi.fn() } }));

const req = {
  orderId: "o1", country: "US", orderNumber: "LE-1", email: "a@b.co", currency: "USD", amountMinor: 100n, description: "x",
  threeDS: false, locale: "en", successUrl: "http://x/s", cancelUrl: "http://x/c", attempt: 1,
};
const ALL_ON = DEFAULT_PAYMENT_SETTINGS;

type Id = "stripe" | "paypal" | "mollie" | "infini";
function fake(id: Id, impl: () => Promise<unknown> = async () => ({ provider: id, providerRef: id, redirectUrl: "" }), extra: Partial<PaymentProvider> = {}): PaymentProvider {
  return { id, configured: () => true, methods: () => ["card"], createSession: vi.fn(impl) as PaymentProvider["createSession"], parseWebhook: vi.fn(), ...extra };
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

describe("payment settings", () => {
  it("defaults: EU prefers Mollie, elsewhere Stripe then PayPal, Infini last", () => {
    const { settings, problems } = loadPaymentSettings({});
    expect(problems).toEqual([]);
    expect(providerOrder("NL", settings)).toEqual(["mollie", "stripe", "infini"]);
    expect(providerOrder("US", settings)).toEqual(["stripe", "paypal", "infini"]);
  });

  it("switches providers off and reorders regions from the environment", () => {
    const { settings, problems } = loadPaymentSettings({
      PAYMENTS_PAYPAL_ENABLED: "false",
      PAYMENTS_ORDER_US: "infini, stripe, paypal",
      PAYMENTS_ORDER_GB: "stripe,infini",
      PAYMENTS_ORDER_DEFAULT: "stripe",
    });
    expect(problems).toEqual([]);
    expect(providerOrder("US", settings)).toEqual(["infini", "stripe"]); // PayPal off
    expect(providerOrder("GB", settings)).toEqual(["stripe", "infini"]); // a country beats the default
    expect(providerOrder("DE", settings)).toEqual(["mollie", "stripe", "infini"]); // EU keeps its own list
    expect(providerOrder("JP", settings)).toEqual(["stripe"]);
  });

  it("reports invalid entries and keeps the default for them", () => {
    const { settings, problems } = loadPaymentSettings({ PAYMENTS_STRIPE_ENABLED: "nope", PAYMENTS_ORDER_US: "stripe,klarna", PAYMENTS_ORDER_USA: "stripe" });
    expect(problems).toHaveLength(3);
    expect(settings.enabled.stripe).toBe(true);
    expect(providerOrder("US", settings)).toEqual(["stripe", "paypal", "infini"]);
  });
});

describe("payment routing", () => {
  it("orders providers by region and leaves out unusable ones", () => {
    const registry = {
      stripe: fake("stripe"),
      paypal: fake("paypal"),
      mollie: fake("mollie"),
      infini: fake("infini", undefined, { supportsCurrency: (c) => c !== "CHF" }),
    };
    expect(providersFor("NL", "EUR", registry, ALL_ON).map((p) => p.id)).toEqual(["mollie", "stripe", "infini"]);
    expect(providersFor("US", "USD", registry, ALL_ON).map((p) => p.id)).toEqual(["stripe", "paypal", "infini"]);
    expect(providersFor("CH", "CHF", registry, ALL_ON).map((p) => p.id)).toEqual(["stripe", "paypal"]);
    const noMethods = { ...registry, paypal: fake("paypal", undefined, { methods: () => [] }) };
    expect(providersFor("US", "USD", noMethods, ALL_ON).map((p) => p.id)).toEqual(["stripe", "infini"]);
  });

  it("lists each option with the methods its page offers", () => {
    const registry = { stripe: fake("stripe"), infini: fake("infini", undefined, { methods: (c) => (c === "US" ? ["stablecoin"] : ["stablecoin", "card"]) }) };
    expect(paymentOptions("US", "USD", registry, ALL_ON)).toEqual([{ provider: "stripe", methods: ["card"] }, { provider: "infini", methods: ["stablecoin"] }]);
  });

  it("uses the client's choice and never moves it to another provider", async () => {
    const registry = { stripe: fake("stripe"), paypal: fake("paypal"), infini: fake("infini", async () => { throw new TechnicalPaymentError("down"); }) };
    await expect(createPaymentSession(req, { provider: "paypal" }, registry, ALL_ON)).resolves.toMatchObject({ provider: "paypal" });
    await expect(createPaymentSession(req, { provider: "infini" }, registry, ALL_ON)).rejects.toBeInstanceOf(TechnicalPaymentError);
    expect(registry.stripe.createSession).not.toHaveBeenCalled();
  });

  it("refuses a choice that is not offered for the country", async () => {
    const registry = { stripe: fake("stripe"), mollie: fake("mollie") };
    await expect(createPaymentSession(req, { provider: "mollie" }, registry, ALL_ON)).rejects.toBeInstanceOf(PaymentMethodUnavailableError);
    const off = { ...ALL_ON, enabled: { ...ALL_ON.enabled, stripe: false } };
    await expect(createPaymentSession(req, { provider: "stripe" }, registry, off)).rejects.toBeInstanceOf(PaymentMethodUnavailableError);
  });

  it("fails over once on a technical error", async () => {
    const registry = { stripe: fake("stripe", async () => { throw new TechnicalPaymentError("timeout"); }), paypal: fake("paypal") };
    await expect(createPaymentSession(req, {}, registry, ALL_ON)).resolves.toMatchObject({ provider: "paypal" });
  });

  it("never fails over when the provider rejects", async () => {
    const registry = { stripe: fake("stripe", async () => { throw new PaymentRejectedError("declined", "card_declined"); }), paypal: fake("paypal") };
    await expect(createPaymentSession(req, {}, registry, ALL_ON)).rejects.toBeInstanceOf(PaymentRejectedError);
    expect(registry.paypal.createSession).not.toHaveBeenCalled();
  });

  it("does not try a third provider", async () => {
    const boom = async () => { throw new TechnicalPaymentError("down"); };
    const registry = { mollie: fake("mollie", boom), stripe: fake("stripe", boom), infini: fake("infini") };
    await expect(createPaymentSession({ ...req, country: "DE", currency: "EUR" }, {}, registry, ALL_ON)).rejects.toBeInstanceOf(TechnicalPaymentError);
    expect(registry.infini.createSession).not.toHaveBeenCalled();
  });
});
