import type { NextRequest } from "next/server";
import { clientIp, fail, handleError, ok, parseJson } from "@/lib/http/api";
import { AdminError } from "@/lib/http/admin-error";
import { rateLimit } from "@/lib/security/rate-limit";
import { bookingSchema, requestAppointment } from "@/modules/crm/appointments";
import { requireHuman } from "@/lib/security/turnstile";

/** POST /appointments (DESIGN.md §7.1): public, rate-limited. */
export async function POST(req: NextRequest) {
  const bot = await requireHuman(req);
  if (bot) return bot;
  const ip = clientIp(req);
  if (!(await rateLimit(`appointment:${ip ?? "unknown"}`, 5, 3600))) return fail(429, "rate_limited", "Too many requests. Please try again later.");
  const parsed = await parseJson(req, bookingSchema);
  if ("error" in parsed) return parsed.error;
  try {
    const a = await requestAppointment(parsed.data, ip);
    return ok({ id: a.id, status: a.status }, { status: 201 });
  } catch (err) {
    if (err instanceof AdminError) return fail(err.status, err.code, err.message);
    return handleError(err, "appointments.request");
  }
}
