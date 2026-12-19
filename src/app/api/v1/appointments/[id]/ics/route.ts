import type { NextRequest } from "next/server";
import { fail } from "@/lib/http/api";
import { icsForClient, verifyAppointmentKey } from "@/modules/crm/appointments";

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!verifyAppointmentKey(id, req.nextUrl.searchParams.get("key"))) return fail(404, "not_found", "Appointment not found.");
  return new Response(await icsForClient(id), { headers: { "Content-Type": "text/calendar; charset=utf-8", "Content-Disposition": 'attachment; filename="luxe-echo-appointment.ics"', "Cache-Control": "no-store" } });
}
