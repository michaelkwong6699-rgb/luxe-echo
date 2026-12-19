import type { NextRequest } from "next/server";
import { BRAND } from "@/lib/brand";
import { trackClick } from "@/modules/crm/campaigns";

/** Click tracking: only links we signed are followed (no open redirect); anything else goes home. */
export async function GET(req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const sp = req.nextUrl.searchParams;
  const target = /^[A-Za-z0-9_-]{10,40}$/.test(token) ? await trackClick(token, sp.get("u"), sp.get("s")).catch(() => null) : null;
  return Response.redirect(target ?? BRAND.siteUrl, 302);
}
