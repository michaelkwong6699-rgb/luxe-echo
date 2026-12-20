import type { NextRequest } from "next/server";
import { fail, clientIp } from "@/lib/http/api";
import { rateLimit } from "@/lib/security/rate-limit";
import { customerFromRequest } from "@/modules/auth/session";
import { exportCustomerData } from "@/modules/customers/privacy";
import { db } from "@/lib/db";

/** GET /api/v1/account/export — the signed-in client downloads their data (GDPR art. 15 and 20). */
export async function GET(req: NextRequest) {
  const customer = await customerFromRequest(req);
  if (!customer) return fail(401, "unauthenticated", "Please sign in.");
  if (!(await rateLimit(`export:${customer.id}`, 5, 3600))) return fail(429, "rate_limited", "Too many requests. Please try again later.");
  const data = await exportCustomerData(customer.id);
  await db.auditLog.create({ data: { action: "customer.exported", entity: "customer", entityId: customer.id, ip: clientIp(req) } });
  return new Response(JSON.stringify(data, null, 2), {
    headers: { "Content-Type": "application/json; charset=utf-8", "Content-Disposition": 'attachment; filename="luxe-echo-my-data.json"', "Cache-Control": "private, no-store" },
  });
}
