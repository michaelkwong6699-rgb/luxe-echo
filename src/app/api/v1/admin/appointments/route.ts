import { ok } from "@/lib/http/api";
import { APPOINTMENT_FILTERS, listAppointments } from "@/modules/crm/appointments";
import { adminRoute } from "@/modules/staff/route";

export const GET = adminRoute("appointments", async (req) => {
  const f = req.nextUrl.searchParams.get("filter") ?? "upcoming";
  return ok(await listAppointments((APPOINTMENT_FILTERS as readonly string[]).includes(f) ? (f as (typeof APPOINTMENT_FILTERS)[number]) : "upcoming"));
});
