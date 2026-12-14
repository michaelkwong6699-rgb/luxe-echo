import type { NextRequest } from "next/server";
import { ok, fail, handleError } from "@/lib/http/api";
import { logger } from "@/lib/logger";
import { getProvider } from "@/modules/payments/router";
import { WebhookVerificationError } from "@/modules/payments/types";
import { applyPaymentEvent } from "@/modules/orders/service";

/** PSP webhooks: signature verified, 5-minute replay window, idempotent per event (DESIGN.md §7.3.5). */
export async function POST(req: NextRequest, { params }: { params: Promise<{ provider: string }> }) {
  const { provider: id } = await params;
  const provider = getProvider(id);
  if (!provider || !provider.configured()) return fail(404, "not_found", "Unknown provider.");
  const raw = await req.text();
  try {
    const event = await provider.parseWebhook(raw, req.headers);
    const result = await applyPaymentEvent(provider.id, event);
    return ok({ received: true, ...result });
  } catch (err) {
    if (err instanceof WebhookVerificationError) {
      logger.warn("webhook.rejected", { provider: id });
      return fail(400, "invalid_signature", "Signature verification failed.");
    }
    return handleError(err, `webhook.${id}`); // 500 → the PSP retries
  }
}
