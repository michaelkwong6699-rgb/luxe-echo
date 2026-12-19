import { z } from "zod";
import { ok, parseJson } from "@/lib/http/api";
import { cancelAppointment, confirmAppointment, confirmSchema, outcomeSchema, recordOutcome, rescheduleAppointment, updateNotes } from "@/modules/crm/appointments";
import { leadFromAppointment } from "@/modules/crm/leads";
import { can } from "@/lib/rbac";
import { fail } from "@/lib/http/api";
import { adminRoute } from "@/modules/staff/route";

const actionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("confirm") }).extend(confirmSchema.shape),
  z.object({ action: z.literal("reschedule"), startsAt: z.iso.datetime() }),
  z.object({ action: z.literal("cancel") }),
  z.object({ action: z.literal("outcome") }).extend(outcomeSchema.shape),
  z.object({ action: z.literal("notes"), notes: z.string().trim().max(5000).nullable() }),
  z.object({ action: z.literal("lead") }),
]);

export const POST = adminRoute<{ id: string }>("appointments", async (req, { params, actor, staff }) => {
  const parsed = await parseJson(req, actionSchema);
  if ("error" in parsed) return parsed.error;
  const a = parsed.data;
  switch (a.action) {
    case "confirm": await confirmAppointment(params.id, a, actor); break;
    case "reschedule": await rescheduleAppointment(params.id, a.startsAt, actor); break;
    case "cancel": await cancelAppointment(params.id, actor); break;
    case "outcome": await recordOutcome(params.id, a, actor); break;
    case "notes": await updateNotes(params.id, a.notes, actor); break;
    case "lead": {
      if (!can(staff.role, "crm")) return fail(403, "forbidden", "Leads are not available for your role.");
      const l = await leadFromAppointment(params.id, actor);
      return ok({ leadId: l.id });
    }
  }
  return ok({ id: params.id });
});
