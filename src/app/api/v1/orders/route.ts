import type { NextRequest } from "next/server";
import { ok, fail, parseJson, clientIp, handleError } from "@/lib/http/api";
import { rateLimit } from "@/lib/security/rate-limit";
import { readCartToken } from "@/modules/ordering/cookies";
import { checkoutSchema } from "@/modules/checkout/schema";
import { CheckoutError, placeOrder } from "@/modules/checkout/service";
import { customerFromRequest } from "@/modules/auth/session";
import { readSource } from "@/lib/http/source";

/** Places an order and returns the hosted payment page. Requires an `Idempotency-Key` header (DESIGN.md §7.1). */
export async function POST(req: NextRequest) {
  const key = req.headers.get("idempotency-key");
  if (!key || !/^[\w-]{16,100}$/.test(key)) return fail(400, "idempotency_key_required", "An Idempotency-Key header is required.");
  const ip = clientIp(req);
  const parsed = await parseJson(req, checkoutSchema);
  if ("error" in parsed) return parsed.error;
  if (!(await rateLimit(`order-ip:${ip ?? "unknown"}`, 60, 600)) || !(await rateLimit(`order-email:${parsed.data.email}`, 10, 600))) {
    return fail(429, "rate_limited", "Too many attempts. Please wait a few minutes.");
  }
  try {
    const customer = await customerFromRequest(req);
    const res = await placeOrder(readCartToken(req), parsed.data, key, { ip, userAgent: req.headers.get("user-agent"), customerId: customer?.id, source: readSource(req) });
    return ok(res, { status: 201 });
  } catch (err) {
    if (err instanceof CheckoutError) return fail(err.status, err.code, err.message);
    return handleError(err, "checkout.place_order");
  }
}
