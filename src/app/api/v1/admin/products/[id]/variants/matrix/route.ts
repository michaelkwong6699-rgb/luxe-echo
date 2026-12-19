import { ok, parseJson } from "@/lib/http/api";
import { generateMatrix, matrixSchema } from "@/modules/catalog/admin";
import { adminRoute } from "@/modules/staff/route";

export const POST = adminRoute<{ id: string }>("products", async (req, { params, actor }) => {
  const parsed = await parseJson(req, matrixSchema);
  if ("error" in parsed) return parsed.error;
  return ok(await generateMatrix(params.id, parsed.data, actor));
});
