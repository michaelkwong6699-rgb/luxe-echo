import { ok, parseJson } from "@/lib/http/api";
import { board, createLead, leadInputSchema } from "@/modules/crm/leads";
import { adminRoute } from "@/modules/staff/route";

export const GET = adminRoute("crm", async () => ok(await board()));

export const POST = adminRoute("crm", async (req, { actor }) => {
  const parsed = await parseJson(req, leadInputSchema);
  if ("error" in parsed) return parsed.error;
  const l = await createLead(parsed.data, actor);
  return ok({ id: l.id }, { status: 201 });
});
