import { randomUUID } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { BRAND } from "@/lib/brand";
import { ok, fail, handleError } from "@/lib/http/api";
import { signTimestamped } from "@/modules/payments/signature";
import { TEST_WEBHOOK_SECRET, testModeEnabled, testProvider } from "@/modules/payments/test-provider";
import { applyPaymentEvent } from "@/modules/orders/service";

const schema = z.object({
  session: z.string().startsWith("test_cs_"),
  order: z.uuid(),
  amount: z.string().regex(/^\d+$/),
  currency: z.string().length(3),
  outcome: z.enum(["paid", "failed"]),
  returnTo: z.string().optional(),
});

/**
 * Local test PSP only (PAYMENTS_TEST_MODE=true). Emits a signed event through the same verification
 * path as a real webhook. Accepts a plain form post (the test payment page) and redirects back.
 */
export async function POST(req: NextRequest) {
  if (!testModeEnabled()) return fail(404, "not_found", "Not found.");
  const isForm = req.headers.get("content-type")?.includes("form");
  const raw = isForm ? Object.fromEntries(await req.formData()) : await req.json().catch(() => ({}));
  const parsed = schema.safeParse(raw);
  if (!parsed.success) return fail(422, "validation_failed", "Invalid input");
  const { returnTo, ...data } = parsed.data;
  const body = JSON.stringify({ id: `test_evt_${randomUUID()}`, ...data });
  try {
    const event = await testProvider.parseWebhook(body, new Headers({ "le-test-signature": signTimestamped(body, TEST_WEBHOOK_SECRET) }));
    const result = await applyPaymentEvent("test", event);
    if (returnTo?.startsWith(`${BRAND.siteUrl}/`)) return NextResponse.redirect(returnTo, 303);
    return ok(result);
  } catch (err) {
    return handleError(err, "checkout.test_pay");
  }
}
