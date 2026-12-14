import type { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { ok, fail, parseJson } from "@/lib/http/api";
import { addressSchema } from "@/modules/auth/schema";
import { customerFromRequest } from "@/modules/auth/session";

export async function POST(req: NextRequest) {
  const customer = await customerFromRequest(req);
  if (!customer) return fail(401, "unauthenticated", "Please sign in.");
  const parsed = await parseJson(req, addressSchema);
  if ("error" in parsed) return parsed.error;
  const count = await db.address.count({ where: { customerId: customer.id } });
  if (count >= 10) return fail(409, "limit", "You can keep up to 10 addresses.");
  const { company, line2, region, phone, ...a } = parsed.data;
  const address = await db.address.create({ data: { ...a, company: company || null, line2: line2 || null, region: region || null, phone: phone || null, customerId: customer.id, isDefault: count === 0 } });
  return ok(address, { status: 201 });
}
