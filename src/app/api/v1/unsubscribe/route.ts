import type { NextRequest } from "next/server";
import { clientIp, fail, ok } from "@/lib/http/api";
import { readUnsubscribeToken } from "@/lib/security/sign";
import { unsubscribe } from "@/modules/crm/campaigns";

/**
 * Unsubscribe. RFC 8058 one-click (POST with List-Unsubscribe=One-Click, token in the query) and the
 * button on the unsubscribe page (JSON body). Never on GET, so link scanners cannot unsubscribe anyone.
 */
export async function POST(req: NextRequest) {
  const body = req.headers.get("content-type")?.includes("application/json") ? ((await req.json().catch(() => ({}))) as { t?: string; r?: string }) : {};
  const t = body.t ?? req.nextUrl.searchParams.get("t");
  const r = body.r ?? req.nextUrl.searchParams.get("r");
  const email = readUnsubscribeToken(t);
  if (!email) return fail(404, "invalid_link", "This link is not valid.");
  await unsubscribe(email, r && /^[A-Za-z0-9_-]{10,40}$/.test(r) ? r : null, clientIp(req));
  return ok({ unsubscribed: true });
}
