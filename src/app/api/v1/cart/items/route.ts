import type { NextRequest } from "next/server";
import { ok, fail, parseJson, clientIp, handleError } from "@/lib/http/api";
import { CartError, addItem } from "@/modules/ordering/cart";
import { addItemSchema } from "@/modules/ordering/schema";
import { readCartToken, writeCartToken } from "@/modules/ordering/cookies";

export async function POST(req: NextRequest) {
  const parsed = await parseJson(req, addItemSchema);
  if ("error" in parsed) return parsed.error;
  try {
    const { token, cart } = await addItem(readCartToken(req), parsed.data.variantId, parsed.data.quantity, clientIp(req));
    return writeCartToken(ok(cart, { status: 201 }), token);
  } catch (err) {
    if (err instanceof CartError) return fail(err.status, err.code, err.message);
    return handleError(err, "cart.add");
  }
}
