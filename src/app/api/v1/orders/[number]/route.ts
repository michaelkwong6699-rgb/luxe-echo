import type { NextRequest } from "next/server";
import { ok, fail } from "@/lib/http/api";
import { verifyOrderAccess } from "@/modules/orders/access";
import { findOrderByNumber } from "@/modules/orders/service";
import { toOrderDTO } from "@/modules/orders/dto";
import { customerFromRequest } from "@/modules/auth/session";

/** Order status for its owner: the signed-in client, or the signed link from the confirmation email. */
export async function GET(req: NextRequest, { params }: { params: Promise<{ number: string }> }) {
  const { number } = await params;
  const order = await findOrderByNumber(number);
  if (!order) return fail(404, "not_found", "Order not found.");
  const viaLink = verifyOrderAccess(number, req.nextUrl.searchParams.get("key"));
  const owner = !viaLink && order.customerId ? (await customerFromRequest(req))?.id === order.customerId : false;
  if (!viaLink && !owner) return fail(404, "not_found", "Order not found.");
  return ok(toOrderDTO(order));
}
