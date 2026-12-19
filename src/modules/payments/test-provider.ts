import { randomBytes } from "node:crypto";
import { isPublicSite } from "@/lib/release-guard";
import { verifyTimestampedSignature } from "./signature";
import { WebhookVerificationError, type PaymentProvider, type WebhookResult } from "./types";

/**
 * Local test PSP for development and automated tests only. It is active only when
 * PAYMENTS_TEST_MODE=true and must never be enabled on staging or production.
 * Its hosted page is /[locale]/checkout/test-pay, which posts a signed event to /api/v1/webhooks/test.
 */
export const TEST_WEBHOOK_SECRET = "le_test_webhook_secret_not_for_production";

/** Also off on any public site, even if the flag was left on (the server refuses to start then anyway). */
export const testModeEnabled = () => process.env.PAYMENTS_TEST_MODE === "true" && !isPublicSite();

export const testProvider: PaymentProvider = {
  id: "test",
  configured: testModeEnabled,
  methods: () => ["test"],

  async createSession(req) {
    const ref = `test_cs_${randomBytes(12).toString("hex")}`;
    const url = new URL(req.successUrl);
    const page = new URL(`/${req.locale}/checkout/test-pay`, url.origin);
    page.searchParams.set("session", ref);
    page.searchParams.set("order", req.orderId);
    page.searchParams.set("amount", req.amountMinor.toString());
    page.searchParams.set("currency", req.currency);
    page.searchParams.set("success", req.successUrl);
    page.searchParams.set("cancel", req.cancelUrl);
    return { provider: "test" as const, providerRef: ref, redirectUrl: page.toString() };
  },

  async parseWebhook(rawBody, headers): Promise<WebhookResult> {
    if (!testModeEnabled() || !verifyTimestampedSignature(headers.get("le-test-signature"), rawBody, TEST_WEBHOOK_SECRET)) {
      throw new WebhookVerificationError("invalid test signature");
    }
    const e = JSON.parse(rawBody) as { id: string; outcome: "paid" | "failed"; session: string; order: string; amount: string; currency: string };
    return {
      eventId: e.id,
      type: `test.${e.outcome}`,
      outcome: e.outcome,
      providerRef: e.session,
      orderId: e.order,
      amountMinor: BigInt(e.amount),
      currency: e.currency,
      failureCode: e.outcome === "failed" ? "card_declined" : undefined,
    };
  },

  async refund() {
    if (!testModeEnabled()) throw new Error("Test payments are off.");
    return { refundRef: `test_re_${randomBytes(8).toString("hex")}` };
  },
};
