import { ok, parseJson } from "@/lib/http/api";
import { deleteMacro, macroSchema, saveMacro } from "@/modules/crm/tickets";
import { adminRoute } from "@/modules/staff/route";

type P = { id: string };

export const PUT = adminRoute<P>("tickets", async (req, { params, actor }) => {
  const parsed = await parseJson(req, macroSchema);
  if ("error" in parsed) return parsed.error;
  await saveMacro(params.id, parsed.data, actor);
  return ok({ id: params.id });
});

export const DELETE = adminRoute<P>("tickets", async (_req, { params, actor }) => {
  await deleteMacro(params.id, actor);
  return ok({ id: params.id });
});
