import { ok, parseJson } from "@/lib/http/api";
import { deleteLead, getLead, leadInputSchema, updateLead } from "@/modules/crm/leads";
import { adminRoute } from "@/modules/staff/route";

type P = { id: string };

export const GET = adminRoute<P>("crm", async (_req, { params }) => ok(await getLead(params.id)));

export const PUT = adminRoute<P>("crm", async (req, { params, actor }) => {
  const parsed = await parseJson(req, leadInputSchema);
  if ("error" in parsed) return parsed.error;
  await updateLead(params.id, parsed.data, actor);
  return ok({ id: params.id });
});

export const DELETE = adminRoute<P>("crm", async (_req, { params, actor }) => {
  await deleteLead(params.id, actor);
  return ok({ id: params.id });
});
