import { ok, parseJson } from "@/lib/http/api";
import { automationInputSchema, listAutomations, saveAutomation } from "@/modules/crm/automations";
import { adminRoute } from "@/modules/staff/route";

export const GET = adminRoute("crm", async () => ok(await listAutomations()));

export const POST = adminRoute("crm", async (req, { actor }) => {
  const parsed = await parseJson(req, automationInputSchema);
  if ("error" in parsed) return parsed.error;
  const a = await saveAutomation(null, parsed.data, actor);
  return ok({ id: a.id }, { status: 201 });
});
