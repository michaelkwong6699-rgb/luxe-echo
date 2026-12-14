import type { NextRequest } from "next/server";
import { ok, handleError } from "@/lib/http/api";
import { logQuery, searchProducts } from "@/modules/search/service";

/** GET /api/v1/search?q=tote&limit=8 — proxies Meilisearch (DESIGN.md §7.1). */
export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const q = sp.get("q") ?? "";
  const limit = Math.min(24, Math.max(1, Number(sp.get("limit")) || 12));
  try {
    const result = await searchProducts(q, limit);
    if (q.trim().length >= 2 && sp.get("log") === "1") void logQuery(q, sp.get("locale") ?? "en", result.hits.length);
    return ok(result);
  } catch (err) {
    return handleError(err, "search");
  }
}
