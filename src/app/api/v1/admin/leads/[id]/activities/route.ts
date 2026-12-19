import { ok, parseJson } from "@/lib/http/api";
import { activitySchema, addActivity } from "@/modules/crm/leads";
import { adminRoute } from "@/modules/staff/route";

export const POST = adminRoute<{ id: string }>("crm", async (req, { params, actor }) => {
  const parsed = await parseJson(req, activitySchema);
  if ("error" in parsed) return parsed.error;
  const a = await addActivity(params.id, parsed.data, actor);
  return ok({ id: a.id }, { status: 201 });
});
