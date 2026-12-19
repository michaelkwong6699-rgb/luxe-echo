import type { NextRequest } from "next/server";
import { z } from "zod";
import { ok, fail, parseJson, handleError } from "@/lib/http/api";
import { routing } from "@/lib/i18n/routing";
import { db } from "@/lib/db";
import { verifyOrderAccess } from "@/modules/orders/access";
import { CheckoutError, startPayment } from "@/modules/checkout/service";
import { PROVIDER_IDS } from "@/modules/checkout/regions";

const schema = z.object({ order: z.string().max(20), key: z.string().max(64), locale: z.enum(routing.locales).default("en"), paymentProvider: z.enum(PROVIDER_IDS).optional() });

/** Opens a new payment session for an unpaid order, e.g. after the client returned from a declined payment. */
export async function POST(req: NextRequest) {
  const parsed = await parseJson(req, schema);
  if ("error" in parsed) return parsed.error;
  const { order: number, key, locale, paymentProvider } = parsed.data;
  if (!verifyOrderAccess(number, key)) return fail(404, "not_found", "Order not found.");
  const order = await db.order.findUnique({ where: { number }, select: { id: true, status: true } });
  if (!order) return fail(404, "not_found", "Order not found.");
  if (order.status !== "awaiting_payment") return fail(409, "not_payable", "This order can no longer be paid. Please return to your bag.");
  try {
    return ok(await startPayment(order.id, locale, paymentProvider));
  } catch (err) {
    if (err instanceof CheckoutError) return fail(err.status, err.code, err.message);
    return handleError(err, "checkout.session");
  }
}
