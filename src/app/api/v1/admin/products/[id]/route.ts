import { fail, ok, parseJson } from "@/lib/http/api";
import { getProductForEdit, productSchema, updateProduct } from "@/modules/catalog/admin";
import { adminRoute } from "@/modules/staff/route";

type P = { id: string };

export const GET = adminRoute<P>("products", async (_req, { params }) => {
  const product = await getProductForEdit(params.id);
  return product ? ok(product) : fail(404, "not_found", "Product not found.");
});

export const PATCH = adminRoute<P>("products", async (req, { params, actor }) => {
  const parsed = await parseJson(req, productSchema);
  if ("error" in parsed) return parsed.error;
  await updateProduct(params.id, parsed.data, actor);
  return ok({ id: params.id });
});
