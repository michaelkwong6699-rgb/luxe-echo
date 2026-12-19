import { ok, parseJson } from "@/lib/http/api";
import { availabilitySchema, getAvailability, saveAvailability } from "@/modules/crm/appointments";
import { adminRoute } from "@/modules/staff/route";

export const GET = adminRoute("appointments", async () => ok(await getAvailability()));

export const PUT = adminRoute("appointments", async (req, { actor }) => {
  const parsed = await parseJson(req, availabilitySchema);
  if ("error" in parsed) return parsed.error;
  await saveAvailability(parsed.data, actor);
  return ok({ saved: true });
});
