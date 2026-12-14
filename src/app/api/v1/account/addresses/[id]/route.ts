import type { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { ok, fail } from "@/lib/http/api";
import { customerFromRequest } from "@/modules/auth/session";

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const customer = await customerFromRequest(req);
  if (!customer) return fail(401, "unauthenticated", "Please sign in.");
  const { id } = await params;
  const removed = await db.address.deleteMany({ where: { id, customerId: customer.id } });
  if (!removed.count) return fail(404, "not_found", "Address not found.");
  return ok({ deleted: true });
}
