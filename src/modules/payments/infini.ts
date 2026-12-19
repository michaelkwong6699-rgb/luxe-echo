import { createHash, createHmac, createPrivateKey, randomBytes, sign, timingSafeEqual, type KeyObject } from "node:crypto";
import { fromMinor } from "@/lib/currency";
import { logger } from "@/lib/logger";
import { pspFetch } from "./http";
import {
  PaymentRejectedError,
  TechnicalPaymentError,
  WebhookVerificationError,
  type CheckoutRequest,
  type PaymentMethod,
  type PaymentProvider,
  type WebhookResult,
} from "./types";

/**
 * Infini Business acquiring API, hosted checkout mode (developer.infini.money, API v2).
 *
 * - Requests are signed with Ed25519 (INFINI-OPENAPI-V2 signing string, SHA-256 body digest).
 * - Webhooks are HMAC-SHA256 over "{timestamp}.{event_id}.{raw body}". After verifying, the order is
 *   read back from the API, so the outcome never depends on the event's own fields or arrival order.
 * - In the United States Infini does not offer cards, Apple Pay or Google Pay: US orders are limited to
 *   stablecoin payment (pay_methods = crypto). Which tokens and chains appear is set in the Infini
 *   merchant dashboard; only stablecoins should be enabled there.
 */
const BASE = () => (process.env.INFINI_ENV === "live" ? "https://openapi.infini.money" : "https://openapi-sandbox.infini.money");

/** Infini pay_methods codes. Binance Pay (3) is not offered. */
const PAY_METHOD_CODES = { stablecoin: 1, card: 2, apple_pay: 5, google_pay: 6 } as const;
type InfiniMethod = keyof typeof PAY_METHOD_CODES;
const ALL_METHODS: InfiniMethod[] = ["stablecoin", "card", "apple_pay", "google_pay"];

/** Infini settles USD, EUR and GBP among the currencies we sell in (not CHF). */
const CURRENCIES = ["USD", "EUR", "GBP"];

/** Countries where Infini only accepts stablecoins. */
const STABLECOIN_ONLY = ["US"];

/** Longest hosted-page lifetime; never beyond the stock reservation, never under 5 minutes. */
const MAX_EXPIRY_S = 45 * 60;
const MIN_EXPIRY_S = 5 * 60;

/** Methods outside the US, from INFINI_PAY_METHODS (comma list) or all four. */
function configuredMethods(): InfiniMethod[] {
  const raw = process.env.INFINI_PAY_METHODS?.trim();
  if (!raw) return ALL_METHODS;
  const list = raw.split(",").map((s) => s.trim().toLowerCase());
  return ALL_METHODS.filter((m) => list.includes(m) || (m === "stablecoin" && list.includes("crypto")));
}

export function infiniMethods(country: string): InfiniMethod[] {
  const methods = configuredMethods();
  return STABLECOIN_ONLY.includes(country) ? methods.filter((m) => m === "stablecoin") : methods;
}

let cachedKey: { pem: string; key: KeyObject } | undefined;
function privateKey(): KeyObject {
  // Accept a PEM pasted with literal "\n" sequences (common in hosting dashboards).
  const pem = (process.env.INFINI_PRIVATE_KEY ?? "").replace(/\\n/g, "\n").trim();
  if (cachedKey?.pem !== pem) cachedKey = { pem, key: createPrivateKey(pem) };
  return cachedKey.key;
}

/** The headers Infini's v2 authentication expects for one request. */
export function signRequest(opts: { method: string; pathWithQuery: string; body: string; keyId: string; key: KeyObject; timestamp: number; nonce: string }) {
  const digest = `SHA-256=${createHash("sha256").update(opts.body, "utf8").digest("base64")}`;
  const signingString = ["INFINI-OPENAPI-V2", opts.keyId, opts.method.toUpperCase(), opts.pathWithQuery, String(opts.timestamp), opts.nonce, digest].join("\n") + "\n";
  const signature = sign(null, Buffer.from(signingString, "utf8"), opts.key).toString("base64");
  return {
    "X-API-Key-ID": opts.keyId,
    "X-API-Timestamp": String(opts.timestamp),
    "X-API-Nonce": opts.nonce,
    Digest: digest,
    Authorization: `Ed25519 signature="${signature}"`,
  };
}

/** Successful bodies may be bare or wrapped in { code: 0, data }; a non-zero code is an error even on HTTP 200. */
function unwrap(body: Record<string, unknown>): Record<string, unknown> {
  if (typeof body.code !== "number") return body;
  if (body.code === 0) return (body.data as Record<string, unknown> | undefined) ?? body;
  const message = typeof body.detail === "string" ? body.detail : String(body.message ?? `Infini error ${body.code}`);
  if (body.code === 500 || body.code >= 50_000) throw new TechnicalPaymentError(`Infini: ${message}`);
  throw new PaymentRejectedError(message, String(body.code));
}

async function call(method: "GET" | "POST", pathWithQuery: string, payload?: object) {
  const body = payload ? JSON.stringify(payload) : "";
  const headers = signRequest({
    method,
    pathWithQuery,
    body,
    keyId: process.env.INFINI_KEY_ID ?? "",
    key: privateKey(),
    timestamp: Math.floor(Date.now() / 1000),
    nonce: randomBytes(16).toString("base64url"),
  });
  return unwrap(await pspFetch(`${BASE()}${pathWithQuery}`, { method, headers: { ...headers, ...(payload && { "Content-Type": "application/json" }) }, ...(payload && { body }) }));
}

/** Stable UUID for one payment attempt: Infini's request_id makes order creation idempotent. */
export function attemptUuid(seed: string): string {
  const b = createHash("sha256").update(`luxe-echo:infini:${seed}`).digest().subarray(0, 16);
  b[6] = (b[6]! & 0x0f) | 0x50;
  b[8] = (b[8]! & 0x3f) | 0x80;
  const h = b.toString("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

/** Infini amounts have up to 6 decimals; floor to cents (an underpayment of a fraction of a cent still reads as short). */
export function decimalToMinor(value: string): bigint {
  const m = /^(\d+)(?:\.(\d+))?$/.exec(value.trim());
  if (!m) throw new TypeError(`Invalid Infini amount: ${value}`);
  return BigInt(m[1]!) * 100n + BigInt((m[2] ?? "").padEnd(2, "0").slice(0, 2));
}

type InfiniOrder = {
  order_id: string;
  status: string;
  amount: string;
  currency: string;
  amount_confirmed?: string;
  client_reference?: string;
  exception_tags?: string[];
};

export function outcomeFromOrder(o: InfiniOrder): Omit<WebhookResult, "eventId"> {
  const base = { type: `order.${o.status}`, providerRef: o.order_id, currency: o.currency };
  switch (o.status) {
    case "paid":
      return { ...base, outcome: "paid", amountMinor: decimalToMinor(o.amount_confirmed ?? o.amount) };
    case "expired":
      return { ...base, outcome: "expired", failureCode: "expired" };
    case "partial_paid":
      // Expired with only part of the amount received: the client must be refunded by a person.
      logger.error("payment.partial_received", { provider: "infini", ref: o.order_id, received: o.amount_confirmed, of: o.amount });
      return { ...base, outcome: "expired", failureCode: "partial_paid" };
    default:
      // pending (awaiting payment) and processing (confirming on chain): nothing to do yet.
      return { ...base, outcome: "ignored" };
  }
}

async function getOrder(orderId: string) {
  return (await call("GET", `/v2/acquiring/order?order_id=${encodeURIComponent(orderId)}`)) as InfiniOrder;
}

function verifyWebhook(rawBody: string, headers: Headers, now = Math.floor(Date.now() / 1000)): string {
  const ts = headers.get("x-webhook-timestamp") ?? "";
  const eventId = headers.get("x-webhook-event-id") ?? "";
  const signature = (headers.get("x-webhook-signature") ?? "").trim().toLowerCase();
  const secret = process.env.INFINI_WEBHOOK_SECRET ?? "";
  if (!secret || !/^\d+$/.test(ts) || !eventId || !/^[0-9a-f]{64}$/.test(signature)) throw new WebhookVerificationError("missing infini signature headers");
  if (Math.abs(now - Number(ts)) > 300) throw new WebhookVerificationError("stale infini webhook");
  const expected = createHmac("sha256", secret).update(`${ts}.${eventId}.${rawBody}`, "utf8").digest();
  if (!timingSafeEqual(expected, Buffer.from(signature, "hex"))) throw new WebhookVerificationError("bad infini signature");
  return eventId;
}

export const infini: PaymentProvider = {
  id: "infini",
  configured: () => Boolean(process.env.INFINI_KEY_ID && process.env.INFINI_PRIVATE_KEY && process.env.INFINI_WEBHOOK_SECRET),
  methods: (country) => infiniMethods(country) as PaymentMethod[],
  supportsCurrency: (currency) => CURRENCIES.includes(currency),

  async createSession(req: CheckoutRequest) {
    const methods = infiniMethods(req.country);
    if (!methods.length) throw new PaymentRejectedError("Infini offers no payment method for this country.", "no_method");
    const untilReservation = req.expiresAt ? Math.floor((req.expiresAt.getTime() - Date.now()) / 1000) : MAX_EXPIRY_S;
    const res = await call("POST", "/v2/acquiring/order", {
      amount: fromMinor(req.amountMinor),
      currency: req.currency,
      request_id: attemptUuid(`${req.orderId}:${req.attempt}`),
      client_reference: `${req.orderNumber}-${req.attempt}`,
      order_desc: `Luxe Echo ${req.orderNumber}`,
      expires_in: Math.min(MAX_EXPIRY_S, Math.max(MIN_EXPIRY_S, untilReservation)),
      pay_methods: methods.map((m) => PAY_METHOD_CODES[m]),
      email: req.email,
      success_url: req.successUrl,
      failure_url: req.cancelUrl,
    });
    const orderId = typeof res.order_id === "string" ? res.order_id : "";
    const url = typeof res.checkout_url === "string" ? res.checkout_url : "";
    if (!orderId || !url.startsWith("https://")) throw new PaymentRejectedError("Infini returned no checkout link.", "no_checkout_link");
    return { provider: "infini" as const, providerRef: orderId, redirectUrl: url };
  },

  async parseWebhook(rawBody: string, headers: Headers): Promise<WebhookResult> {
    const eventId = verifyWebhook(rawBody, headers);
    let event: { event?: string; order_id?: string };
    try {
      event = JSON.parse(rawBody);
    } catch {
      throw new WebhookVerificationError("infini webhook is not JSON");
    }
    const type = String(event.event ?? "unknown");
    if (!type.startsWith("order.") || typeof event.order_id !== "string") {
      if (type.startsWith("auto_refund.")) logger.info("payment.infini_refund_event", { type, eventId });
      return { eventId, type, outcome: "ignored" };
    }
    try {
      return { ...outcomeFromOrder(await getOrder(event.order_id)), eventId, type };
    } catch (err) {
      if (err instanceof PaymentRejectedError) throw new WebhookVerificationError(`unknown infini order ${event.order_id}`);
      throw err;
    }
  },

  async syncStatus(providerRef: string) {
    const o = await getOrder(providerRef);
    return { ...outcomeFromOrder(o), eventId: `sync:${o.order_id}:${o.status}` };
  },
};
