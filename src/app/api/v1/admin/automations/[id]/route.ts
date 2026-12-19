import { ok, parseJson } from "@/lib/http/api";
import { automationInputSchema, deleteAutomation, getAutomation, saveAutomation } from "@/modules/crm/automations";
import { adminRoute } from "@/modules/staff/route";

type P = { id: string };

export const GET = adminRoute<P>("crm", async (_req, { params }) => ok(await getAutomation(params.id)));

export const PUT = adminRoute<P>("crm", async (req, { params, actor }) => {
  const parsed = await parseJson(req, automationInputSchema);
  if ("error" in parsed) return parsed.error;
  await saveAutomation(params.id, parsed.data, actor);
  return ok({ id: params.id });
});

export const DELETE = adminRoute<P>("crm", async (_req, { params, actor }) => {
  await deleteAutomation(params.id, actor);
  return ok({ id: params.id });
});
