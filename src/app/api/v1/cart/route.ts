import type { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { ok, fail, parseJson, clientIp, handleError } from "@/lib/http/api";
import { CartError, getCart, updateCart } from "@/modules/ordering/cart";
import { updateCartSchema } from "@/modules/ordering/schema";
import { readCartToken, writeCartToken } from "@/modules/ordering/cookies";

export async function GET(req: NextRequest) {
  try {
    return ok(await getCart(readCartToken(req)));
  } catch (err) {
    return handleError(err, "cart.get");
  }
}

export async function PATCH(req: NextRequest) {
  const parsed = await parseJson(req, updateCartSchema);
  if ("error" in parsed) return parsed.error;
  try {
    const { token, cart } = await updateCart(readCartToken(req), parsed.data, clientIp(req));
    return writeCartToken(ok(cart), token);
  } catch (err) {
    if (err instanceof CartError) return fail(err.status, err.code, err.message);
    return handleError(err, "cart.update");
  }
}

/** Empties the bag (called once an order from it has been paid). */
export async function DELETE(req: NextRequest) {
  const token = readCartToken(req);
  try {
    if (token) {
      await db.cart.updateMany({ where: { token }, data: { discountCode: null, giftWrap: false, giftMessage: null } });
      await db.cartItem.deleteMany({ where: { cart: { token } } });
    }
    return ok(await getCart(token));
  } catch (err) {
    return handleError(err, "cart.clear");
  }
}
