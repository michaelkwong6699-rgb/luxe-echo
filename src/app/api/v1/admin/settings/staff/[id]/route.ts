import { ok, parseJson } from "@/lib/http/api";
import { staffUpdateSchema, updateStaff } from "@/modules/settings/admin";
import { adminRoute } from "@/modules/staff/route";

export const PATCH = adminRoute<{ id: string }>("staff", async (req, { params, actor }) => {
  const parsed = await parseJson(req, staffUpdateSchema);
  if ("error" in parsed) return parsed.error;
  return ok(await updateStaff(params.id, parsed.data, actor));
});
