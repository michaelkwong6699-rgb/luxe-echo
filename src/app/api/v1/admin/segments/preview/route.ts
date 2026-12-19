import { z } from "zod";
import { ok, parseJson } from "@/lib/http/api";
import { rulesSchema } from "@/modules/crm/rules";
import { previewRules } from "@/modules/crm/segments";
import { adminRoute } from "@/modules/staff/route";

/** Read-only: how many clients the rules match now, with a sample. */
export const POST = adminRoute(["crm"], async (req) => {
  const parsed = await parseJson(req, z.object({ rules: rulesSchema }));
  if ("error" in parsed) return parsed.error;
  return ok(await previewRules(parsed.data.rules));
});
