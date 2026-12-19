import { createHash, createHmac, generateKeyPairSync, verify } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { attemptUuid, decimalToMinor, infini } from "./infini";
import { PaymentRejectedError, TechnicalPaymentError, WebhookVerificationError } from "./types";

vi.mock("@/lib/logger", () => ({ logger: { warn: vi.fn(), info: vi.fn(), error: vi.fn() } }));

const { privateKey, publicKey } = generateKeyPairSync("ed25519");
const PEM = privateKey.export({ type: "pkcs8", format: "pem" }).toString();
const SECRET = "infini_webhook_secret";

const req = {
  orderId: "ord_1", country: "US", orderNumber: "LE-2612-0001", email: "client@example.com", currency: "USD", amountMinor: 145000n,
  description: "Coda Clutch", threeDS: false, locale: "en", successUrl: "https://shop.example/en/checkout/success?order=LE-2612-0001&key=k",
  cancelUrl: "https://shop.example/en/checkout?cancelled=1", attempt: 1,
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
const header = (c: Call, k: string) => (c.init.headers as Record<string, string>)[k];
const body = (c: Call) => JSON.parse(String(c.init.body));
const CREATED: [number, unknown] = [200, { order_id: "inf_ord_1", request_id: "x", checkout_url: "https://checkout.infini.money/pay/abc", client_reference: "LE-2612-0001-1" }];

function webhook(payload: object, opts: { ts?: number; eventId?: string; secret?: string; tamper?: boolean } = {}) {
  const raw = JSON.stringify(payload);
  const ts = String(opts.ts ?? Math.floor(Date.now() / 1000));
  const eventId = opts.eventId ?? "evt_123";
  const sig = createHmac("sha256", opts.secret ?? SECRET).update(`${ts}.${eventId}.${raw}`).digest("hex");
  const headers = new Headers({ "x-webhook-timestamp": ts, "x-webhook-event-id": eventId, "x-webhook-signature": sig, "x-webhook-signature-version": "v1" });
  return { raw: opts.tamper ? raw.replace("paid", "PAID") : raw, headers };
}

beforeEach(() => {
  vi.stubEnv("INFINI_KEY_ID", "5HueCGU8rMjxEXxiPuD5BDku4MkFqeZy");
  vi.stubEnv("INFINI_PRIVATE_KEY", PEM.replace(/\n/g, "\\n")); // as pasted in a hosting dashboard
  vi.stubEnv("INFINI_WEBHOOK_SECRET", SECRET);
});
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

describe("Infini availability", () => {
  it("offers only stablecoin payment in the US, and cards and wallets elsewhere", () => {
    expect(infini.methods("US")).toEqual(["stablecoin"]);
    expect(infini.methods("DE")).toEqual(["stablecoin", "card", "apple_pay", "google_pay"]);
    vi.stubEnv("INFINI_PAY_METHODS", "crypto,card");
    expect(infini.methods("GB")).toEqual(["stablecoin", "card"]);
    vi.stubEnv("INFINI_PAY_METHODS", "card");
    expect(infini.methods("US")).toEqual([]); // nothing Infini may offer there
  });

  it("charges in USD, EUR and GBP but not CHF", () => {
    expect(["USD", "EUR", "GBP", "CHF"].map((c) => infini.supportsCurrency!(c))).toEqual([true, true, true, false]);
  });

  it("needs a key id, a private key and a webhook secret", () => {
    expect(infini.configured()).toBe(true);
    vi.stubEnv("INFINI_WEBHOOK_SECRET", "");
    expect(infini.configured()).toBe(false);
  });
});

describe("Infini checkout", () => {
  it("creates a stablecoin-only hosted order for a US client, signed with Ed25519", async () => {
    respond(CREATED);
    const s = await infini.createSession(req);
    expect(s).toEqual({ provider: "infini", providerRef: "inf_ord_1", redirectUrl: "https://checkout.infini.money/pay/abc" });

    const c = calls[0]!;
    expect(c.url).toBe("https://openapi-sandbox.infini.money/v2/acquiring/order");
    expect(body(c)).toMatchObject({
      amount: "1450.00", currency: "USD", client_reference: "LE-2612-0001-1", pay_methods: [1], email: "client@example.com",
      success_url: req.successUrl, failure_url: req.cancelUrl, expires_in: 2700,
    });
    expect(body(c).request_id).toBe(attemptUuid("ord_1:1"));

    // The signature verifies against the public key over Infini's v2 signing string.
    const digest = `SHA-256=${createHash("sha256").update(String(c.init.body)).digest("base64")}`;
    expect(header(c, "Digest")).toBe(digest);
    const signing = ["INFINI-OPENAPI-V2", header(c, "X-API-Key-ID"), "POST", "/v2/acquiring/order", header(c, "X-API-Timestamp"), header(c, "X-API-Nonce"), digest].join("\n") + "\n";
    const sig = /^Ed25519 signature="(.+)"$/.exec(header(c, "Authorization") ?? "")![1]!;
    expect(verify(null, Buffer.from(signing), publicKey, Buffer.from(sig, "base64"))).toBe(true);
    expect(header(c, "X-API-Nonce")).toMatch(/^[A-Za-z0-9_-]{22}$/);
  });

  it("offers card, Apple Pay and Google Pay outside the US, live host when INFINI_ENV=live", async () => {
    vi.stubEnv("INFINI_ENV", "live");
    respond(CREATED);
    await infini.createSession({ ...req, country: "DE", currency: "EUR", attempt: 2 });
    expect(calls[0]!.url).toBe("https://openapi.infini.money/v2/acquiring/order");
    expect(body(calls[0]!)).toMatchObject({ currency: "EUR", pay_methods: [1, 2, 5, 6], client_reference: "LE-2612-0001-2" });
  });

  it("never lets the hosted page outlive the stock reservation", async () => {
    respond(CREATED, CREATED);
    await infini.createSession({ ...req, expiresAt: new Date(Date.now() + 20 * 60_000) });
    expect(body(calls[0]!).expires_in).toBeGreaterThan(1190);
    expect(body(calls[0]!).expires_in).toBeLessThanOrEqual(1200);
    respond(CREATED);
    await infini.createSession({ ...req, expiresAt: new Date(Date.now() - 60_000) });
    expect(body(calls[0]!).expires_in).toBe(300);
  });

  it("reads a wrapped success body and treats a non-zero code as a rejection", async () => {
    respond([200, { code: 0, message: "ok", data: { order_id: "inf_2", checkout_url: "https://checkout.infini.money/pay/def" } }]);
    await expect(infini.createSession(req)).resolves.toMatchObject({ providerRef: "inf_2" });
    respond([200, { code: 40006, message: "Invalid request", detail: "amount must be greater than 0.1" }]);
    await expect(infini.createSession(req)).rejects.toMatchObject({ code: "40006" });
    respond([409, { code: 40902, message: "Conflict", detail: "client_reference duplicate" }]);
    await expect(infini.createSession(req)).rejects.toBeInstanceOf(PaymentRejectedError);
  });

  it("classifies outages as technical (eligible for nothing but a retry)", async () => {
    respond([503, {}]);
    await expect(infini.createSession(req)).rejects.toBeInstanceOf(TechnicalPaymentError);
  });
});

describe("Infini webhooks", () => {
  const order = (status: string, extra: object = {}) => ({ order_id: "inf_ord_1", status, amount: "1450", currency: "USD", amount_confirmed: "0", client_reference: "LE-2612-0001-1", ...extra });

  it("verifies the HMAC, then reads the order back before trusting it", async () => {
    respond([200, order("paid", { amount_confirmed: "1450.000000" })]);
    const { raw, headers } = webhook({ event: "order.completed", order_id: "inf_ord_1", status: "paid" });
    const r = await infini.parseWebhook(raw, headers);
    expect(r).toMatchObject({ eventId: "evt_123", type: "order.completed", outcome: "paid", providerRef: "inf_ord_1", amountMinor: 145000n, currency: "USD" });
    expect(calls[0]!.url).toBe("https://openapi-sandbox.infini.money/v2/acquiring/order?order_id=inf_ord_1");
    expect(calls[0]!.init.method).toBe("GET");
  });

  it("rejects a tampered body, a wrong secret and a stale timestamp", async () => {
    respond();
    const tampered = webhook({ event: "order.completed", order_id: "inf_ord_1", status: "paid" }, { tamper: true });
    await expect(infini.parseWebhook(tampered.raw, tampered.headers)).rejects.toBeInstanceOf(WebhookVerificationError);
    const wrong = webhook({ event: "order.completed", order_id: "inf_ord_1" }, { secret: "other" });
    await expect(infini.parseWebhook(wrong.raw, wrong.headers)).rejects.toBeInstanceOf(WebhookVerificationError);
    const stale = webhook({ event: "order.completed", order_id: "inf_ord_1" }, { ts: Math.floor(Date.now() / 1000) - 301 });
    await expect(infini.parseWebhook(stale.raw, stale.headers)).rejects.toBeInstanceOf(WebhookVerificationError);
    await expect(infini.parseWebhook("{}", new Headers())).rejects.toBeInstanceOf(WebhookVerificationError);
    expect(calls).toHaveLength(0);
  });

  it("maps expiry, partial payment and in-flight states", async () => {
    respond([200, order("expired")], [200, order("partial_paid", { amount_confirmed: "700" })], [200, order("processing")]);
    const ev = (n: string) => webhook({ event: "order.update", order_id: "inf_ord_1" }, { eventId: n });
    const a = ev("e1"), b = ev("e2"), c = ev("e3");
    await expect(infini.parseWebhook(a.raw, a.headers)).resolves.toMatchObject({ outcome: "expired" });
    await expect(infini.parseWebhook(b.raw, b.headers)).resolves.toMatchObject({ outcome: "expired", failureCode: "partial_paid" });
    await expect(infini.parseWebhook(c.raw, c.headers)).resolves.toMatchObject({ outcome: "ignored" });
  });

  it("ignores events that are not about an order", async () => {
    respond();
    const { raw, headers } = webhook({ event: "subscription.update", subscription_id: "s1" });
    await expect(infini.parseWebhook(raw, headers)).resolves.toMatchObject({ outcome: "ignored", eventId: "evt_123" });
    expect(calls).toHaveLength(0);
  });

  it("checks status when the client returns from the hosted page", async () => {
    respond([200, order("paid", { amount_confirmed: "1450" })]);
    await expect(infini.syncStatus!("inf_ord_1")).resolves.toMatchObject({ outcome: "paid", eventId: "sync:inf_ord_1:paid", amountMinor: 145000n });
  });
});

describe("Infini helpers", () => {
  it("derives a stable, valid UUID per attempt", () => {
    expect(attemptUuid("ord_1:1")).toBe(attemptUuid("ord_1:1"));
    expect(attemptUuid("ord_1:1")).not.toBe(attemptUuid("ord_1:2"));
    expect(attemptUuid("ord_1:1")).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  });

  it("floors six-decimal amounts to cents", () => {
    expect(decimalToMinor("1450.000000")).toBe(145000n);
    expect(decimalToMinor("1449.999999")).toBe(144999n);
    expect(decimalToMinor("1")).toBe(100n);
  });
});
