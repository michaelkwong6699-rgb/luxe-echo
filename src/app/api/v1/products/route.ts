import type { NextRequest } from "next/server";
import { ok, handleError } from "@/lib/http/api";
import { getListing } from "@/modules/catalog/service";

/** GET /api/v1/products?scope=bags&color=Ink&sort=price-asc&page=2 */
export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const raw = Object.fromEntries(sp.entries());
  const locale = sp.get("locale") ?? "en";
  try {
    const r = await getListing(sp.get("scope") ?? "all", raw, locale);
    return ok({ items: r.items, facets: r.facets }, { headers: { "Cache-Control": "public, s-maxage=60" } });
  } catch (err) {
    return handleError(err, "products.list");
  }
}
