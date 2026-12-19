import type { ProviderId } from "../checkout/regions";

export interface CheckoutRequest {
  orderId: string;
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
