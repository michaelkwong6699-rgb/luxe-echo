import type { NextRequest } from "next/server";
import { ok, fail, handleError } from "@/lib/http/api";
import { getProduct } from "@/modules/catalog/service";

export async function GET(req: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  try {
    const product = await getProduct(slug, req.nextUrl.searchParams.get("locale") ?? "en");
    if (!product) return fail(404, "not_found", "Product not found.");
    return ok(product, { headers: { "Cache-Control": "public, s-maxage=60" } });
  } catch (err) {
    return handleError(err, "products.get");
  }
}
