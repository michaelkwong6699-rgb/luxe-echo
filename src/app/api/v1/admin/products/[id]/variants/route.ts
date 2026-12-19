import { z } from "zod";
import { ok, parseJson } from "@/lib/http/api";
import { saveVariants, variantSchema } from "@/modules/catalog/admin";
import { adminRoute } from "@/modules/staff/route";

export const PUT = adminRoute<{ id: string }>("products", async (req, { params, actor }) => {
  const parsed = await parseJson(req, z.object({ variants: z.array(variantSchema).max(300) }));
  if ("error" in parsed) return parsed.error;
  await saveVariants(params.id, parsed.data.variants, actor);
  return ok({ saved: parsed.data.variants.length });
});
