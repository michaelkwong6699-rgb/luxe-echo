import type { NextRequest } from "next/server";
import { z } from "zod";
import { ok, fail, parseJson, clientIp, handleError } from "@/lib/http/api";
import { CartError, removeItem, updateItem } from "@/modules/ordering/cart";
import { updateItemSchema } from "@/modules/ordering/schema";
import { readCartToken } from "@/modules/ordering/cookies";

type Ctx = { params: Promise<{ id: string }> };
const idSchema = z.uuid();

export async function PATCH(req: NextRequest, { params }: Ctx) {
  const { id } = await params;
  if (!idSchema.safeParse(id).success) return fail(404, "not_found", "Item not found.");
  const parsed = await parseJson(req, updateItemSchema);
  if ("error" in parsed) return parsed.error;
  try {
    return ok(await updateItem(readCartToken(req), id, parsed.data.quantity, clientIp(req)));
  } catch (err) {
    if (err instanceof CartError) return fail(err.status, err.code, err.message);
    return handleError(err, "cart.item_update");
  }
}

export async function DELETE(req: NextRequest, { params }: Ctx) {
  const { id } = await params;
  if (!idSchema.safeParse(id).success) return fail(404, "not_found", "Item not found.");
  try {
    return ok(await removeItem(readCartToken(req), id, clientIp(req)));
  } catch (err) {
    if (err instanceof CartError) return fail(err.status, err.code, err.message);
    return handleError(err, "cart.item_remove");
  }
}
