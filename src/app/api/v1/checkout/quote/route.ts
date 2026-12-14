import type { NextRequest } from "next/server";
import { ok, fail, parseJson, handleError } from "@/lib/http/api";
import { readCartToken } from "@/modules/ordering/cookies";
import { quoteSchema } from "@/modules/checkout/schema";
import { CheckoutError, quoteCart } from "@/modules/checkout/service";
import { quoteToDTO } from "@/modules/checkout/quote";
import { isShippingCountry } from "@/modules/checkout/regions";

/** Prices the bag for a destination and currency (duties and taxes included). */
export async function POST(req: NextRequest) {
  const parsed = await parseJson(req, quoteSchema);
  if ("error" in parsed) return parsed.error;
  if (!isShippingCountry(parsed.data.country)) return fail(422, "unsupported_country", "We don't deliver to this country yet.");
  try {
    const { quote } = await quoteCart(readCartToken(req), parsed.data.country, parsed.data.currency);
    return ok(quoteToDTO(quote));
  } catch (err) {
    if (err instanceof CheckoutError) return fail(err.status, err.code, err.message);
    return handleError(err, "checkout.quote");
  }
}
