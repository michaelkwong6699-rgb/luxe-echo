import type { ProviderId } from "../checkout/regions";

export interface CheckoutRequest {
  orderId: string;
  /** Billing country (ISO 3166-1 alpha-2); decides which methods a provider may show. */
  country: string;
  orderNumber: string;
  email: string;
  currency: string; // ISO 4217, upper case
  amountMinor: bigint;
  description: string;
  threeDS: boolean;
  locale: string;
  successUrl: string;
  cancelUrl: string;
  attempt: number;
  /** When the stock reservation lapses; a provider with its own expiry should not outlive it. */
  expiresAt?: Date;
}

/** What the client can pay with on a provider's hosted page (shown at checkout). */
export type PaymentMethod = "card" | "apple_pay" | "google_pay" | "paypal" | "ideal" | "bancontact" | "stablecoin" | "test";

export interface PaymentOption {
  provider: ProviderId;
  methods: PaymentMethod[];
}

export interface PaymentSession {
  provider: ProviderId;
  providerRef: string;
  redirectUrl: string;
}

export type WebhookOutcome = "paid" | "failed" | "expired" | "refunded" | "ignored";

export interface WebhookResult {
  eventId: string;
  type: string;
  outcome: WebhookOutcome;
  providerRef?: string;
  orderId?: string;
  amountMinor?: bigint;
  currency?: string;
  failureCode?: string;
}

export interface RefundRequest {
  providerRef: string;
  amountMinor: bigint;
  currency: string;
  key: string;
}

export interface PaymentProvider {
  id: ProviderId;
  configured(): boolean;
  createSession(req: CheckoutRequest): Promise<PaymentSession>;
  /** Verifies signature and freshness; throws WebhookVerificationError when the request is not authentic. */
  parseWebhook(rawBody: string, headers: Headers): Promise<WebhookResult>;
  /**
   * Asks the PSP for the session's current state (used when the client returns from the hosted page,
   * so the order confirms even when a webhook is late). Must be safe to call repeatedly.
   */
  syncStatus?(providerRef: string): Promise<WebhookResult>;
  /** Methods the hosted page offers for this billing country; an empty list hides the provider there. */
  methods(country: string): PaymentMethod[];
  /**
   * Refunds part or all of a captured payment; `key` makes a retry harmless. A provider without it is
   * refunded in its own dashboard and the refund is recorded in the admin by hand.
   */
  refund?(req: RefundRequest): Promise<{ refundRef: string }>;
  /** Whether the provider can charge in this currency (default: yes). */
  supportsCurrency?(currency: string): boolean;
}

/** The PSP could not be reached or failed on its side (timeout, network, 5xx). The only case that may fail over (DESIGN.md §7.3.2). */
export class TechnicalPaymentError extends Error {
  readonly kind = "technical";
}

/** The PSP refused the request (validation, risk, account). Never retried on another PSP. */
export class PaymentRejectedError extends Error {
  readonly kind = "rejected";
  constructor(message: string, public code?: string, public status?: number) {
    super(message);
  }
}

export class WebhookVerificationError extends Error {}

/** The client chose a provider that is not offered for this country or currency. */
export class PaymentMethodUnavailableError extends Error {}
