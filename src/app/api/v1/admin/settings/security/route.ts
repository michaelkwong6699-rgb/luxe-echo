import { ok, parseJson } from "@/lib/http/api";
import { saveSecurity, securityInputSchema } from "@/modules/settings/admin";
import { securitySettings } from "@/modules/staff/service";
import { adminRoute } from "@/modules/staff/route";

export const GET = adminRoute("settings", async (_req, { ip }) => ok({ ...(await securitySettings()), yourIp: ip }));

export const PUT = adminRoute("settings", async (req, { actor }) => {
  const parsed = await parseJson(req, securityInputSchema);
  if ("error" in parsed) return parsed.error;
  await saveSecurity(parsed.data, actor);
  return ok(await securitySettings());
});
