import type { NextRequest } from "next/server";
import { ok, parseJson } from "@/lib/http/api";
import { paymentOptionsSchema } from "@/modules/checkout/schema";
import { PROVIDERS, currentPaymentSettings, paymentOptions } from "@/modules/payments/router";

/** Payment options for a billing country and currency, in the region's configured order. */
export async function POST(req: NextRequest) {
  const parsed = await parseJson(req, paymentOptionsSchema);
  if ("error" in parsed) return parsed.error;
  return ok(paymentOptions(parsed.data.country, parsed.data.currency, PROVIDERS, (await currentPaymentSettings()).settings));
}
