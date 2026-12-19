import type { NextRequest } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { ok, fail, parseJson, clientIp } from "@/lib/http/api";
import { customerFromRequest, writeSessionCookie } from "@/modules/auth/session";
import { deleteAccount } from "@/modules/auth/service";

const prefs = z.object({ acceptsMarketing: z.boolean().optional(), firstName: z.string().trim().min(1).max(80).optional(), lastName: z.string().trim().min(1).max(80).optional() });

export async function PATCH(req: NextRequest) {
  const customer = await customerFromRequest(req);
  if (!customer) return fail(401, "unauthenticated", "Please sign in.");
  const parsed = await parseJson(req, prefs);
  if ("error" in parsed) return parsed.error;
  const updated = await db.customer.update({ where: { id: customer.id }, data: parsed.data });
  if (parsed.data.acceptsMarketing !== undefined) {
    await db.consent.create({ data: { customerId: customer.id, email: customer.email, type: "newsletter", granted: parsed.data.acceptsMarketing, ip: clientIp(req) } });
  }
  return ok({ acceptsMarketing: updated.acceptsMarketing, firstName: updated.firstName, lastName: updated.lastName });
}

/** Erases the account's personal data (orders are kept, anonymised, for accounting). */
export async function DELETE(req: NextRequest) {
  const customer = await customerFromRequest(req);
  if (!customer) return fail(401, "unauthenticated", "Please sign in.");
  await deleteAccount(customer.id);
  return writeSessionCookie(ok({ deleted: true }), null);
}
