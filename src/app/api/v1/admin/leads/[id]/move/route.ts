import { ok, parseJson } from "@/lib/http/api";
import { moveLead, moveSchema } from "@/modules/crm/leads";
import { adminRoute } from "@/modules/staff/route";

export const POST = adminRoute<{ id: string }>("crm", async (req, { params, actor }) => {
  const parsed = await parseJson(req, moveSchema);
  if ("error" in parsed) return parsed.error;
  const l = await moveLead(params.id, parsed.data, actor);
  return ok({ id: l.id, stage: l.stage });
});
