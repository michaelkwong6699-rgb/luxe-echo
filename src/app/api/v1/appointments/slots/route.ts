import type { NextRequest } from "next/server";
import { fail, ok, clientIp } from "@/lib/http/api";
import { rateLimit } from "@/lib/security/rate-limit";
import { freeSlots } from "@/modules/crm/appointments";

/** Free Client Care slots, as UTC instants; the page shows them in the client's time zone. */
export async function GET(req: NextRequest) {
  if (!(await rateLimit(`slots:${clientIp(req) ?? "unknown"}`, 120, 600))) return fail(429, "rate_limited", "Too many requests.");
  const sp = req.nextUrl.searchParams;
  const from = /^\d{4}-\d{2}-\d{2}$/.test(sp.get("from") ?? "") ? sp.get("from") : null;
  return ok(await freeSlots(from, Math.min(14, Number(sp.get("days") ?? 7) || 7)));
}
