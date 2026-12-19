import type { NextRequest } from "next/server";
import { z } from "zod";
import { clientIp, fail, handleError, ok, parseJson } from "@/lib/http/api";
import { AdminError } from "@/lib/http/admin-error";
import { rateLimit } from "@/lib/security/rate-limit";
import { cancelAppointment, getAppointmentForClient, rescheduleAppointment, verifyAppointmentKey } from "@/modules/crm/appointments";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(req: NextRequest, { params }: Ctx) {
  const a = await getAppointmentForClient((await params).id, req.nextUrl.searchParams.get("key"));
  return a ? ok(a) : fail(404, "not_found", "Appointment not found.");
}

const schema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("cancel"), key: z.string() }),
  z.object({ action: z.literal("reschedule"), key: z.string(), startsAt: z.iso.datetime() }),
]);

/** The client moves or cancels from the link in their email. */
export async function POST(req: NextRequest, { params }: Ctx) {
  const { id } = await params;
  const ip = clientIp(req);
  if (!(await rateLimit(`appointment-change:${ip ?? "unknown"}`, 10, 3600))) return fail(429, "rate_limited", "Too many requests. Please try again later.");
  const parsed = await parseJson(req, schema);
  if ("error" in parsed) return parsed.error;
  if (!verifyAppointmentKey(id, parsed.data.key)) return fail(404, "not_found", "Appointment not found.");
  const current = await getAppointmentForClient(id, parsed.data.key);
  if (!current?.canChange) return fail(409, "locked", "This appointment can no longer be changed online. Please write to Client Care.");
  try {
    if (parsed.data.action === "cancel") await cancelAppointment(id, null, ip);
    else await rescheduleAppointment(id, parsed.data.startsAt, null, ip);
    return ok(await getAppointmentForClient(id, parsed.data.key));
  } catch (err) {
    if (err instanceof AdminError) return fail(err.status, err.code, err.message);
    return handleError(err, "appointments.change");
  }
}
