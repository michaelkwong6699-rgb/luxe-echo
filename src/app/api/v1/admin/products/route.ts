import { z } from "zod";
import { ok, parseJson } from "@/lib/http/api";
import { createProduct, listProducts, productSchema } from "@/modules/catalog/admin";
import { adminRoute } from "@/modules/staff/route";

const query = z.object({ q: z.string().trim().max(100).optional(), status: z.enum(["draft", "active", "archived"]).optional(), page: z.coerce.number().int().min(1).max(10_000).default(1) });

export const GET = adminRoute("products", async (req) => {
  const q = query.parse(Object.fromEntries(req.nextUrl.searchParams));
  return ok(await listProducts(q));
});

/** New products always start as drafts: they need variants and images before they can go live. */
export const POST = adminRoute("products", async (req, { actor }) => {
  const parsed = await parseJson(req, productSchema.extend({ status: z.literal("draft").default("draft") }));
  if ("error" in parsed) return parsed.error;
  const product = await createProduct(parsed.data, actor);
  return ok({ id: product.id }, { status: 201 });
});
