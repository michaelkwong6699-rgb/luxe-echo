import { cookies, headers } from "next/headers";
import { forbidden, redirect } from "next/navigation";
import type { NextRequest, NextResponse } from "next/server";
import { fail } from "@/lib/http/api";
import { can, type Area } from "@/lib/rbac";
import { clientIpFrom, ipAllowed } from "./ip";
import { securitySettings, staffForSession, type StaffContext } from "./service";

export const ADMIN_COOKIE = "LE_ADMIN";

export function writeAdminCookie(res: NextResponse, token: string | null) {
  // A browser-session cookie: the server enforces the 15-minute idle limit and the 12-hour cap.
  res.cookies.set(ADMIN_COOKIE, token ?? "", {
    httpOnly: true,
    sameSite: "strict",
    secure: process.env.SITE_URL?.startsWith("https") === true,
    path: "/",
    ...(token ? {} : { maxAge: 0 }),
  });
  return res;
}

/** Server components: the signed-in staff member with access to `area`, or a redirect / 403. */
export async function requireStaffPage(area?: Area): Promise<StaffContext & { ip: string | null }> {
  const h = await headers();
  const ip = clientIpFrom(h);
  if (!ipAllowed(ip, (await securitySettings()).ipAllowlist)) forbidden();
  const staff = await staffForSession((await cookies()).get(ADMIN_COOKIE)?.value);
  if (!staff) redirect("/admin/login");
  if (area && !can(staff.role, area)) forbidden();
  return { ...staff, ip };
}

export interface AdminCtx {
  staff: StaffContext;
  ip: string | null;
}

/**
 * Route handlers under /api/v1/admin: session, IP allowlist, same-origin check for writes and the role
 * matrix, in that order. 401 without a session, 403 for everything else that is not allowed.
 */
export async function adminGuard(req: NextRequest, area: Area | Area[]): Promise<AdminCtx | { response: NextResponse }> {
  const ip = clientIpFrom(req.headers);
  if (!ipAllowed(ip, (await securitySettings()).ipAllowlist)) return { response: fail(403, "ip_blocked", "Access from this network is not allowed.") };
  const staff = await staffForSession(req.cookies.get(ADMIN_COOKIE)?.value);
  if (!staff) return { response: fail(401, "unauthenticated", "Please sign in.") };
  if (req.method !== "GET" && req.method !== "HEAD") {
    const origin = req.headers.get("origin");
    if (origin && origin !== req.nextUrl.origin && origin !== new URL(process.env.SITE_URL ?? req.nextUrl.origin).origin) {
      return { response: fail(403, "bad_origin", "Cross-site request refused.") };
    }
  }
  const areas = Array.isArray(area) ? area : [area];
  if (!areas.some((a) => can(staff.role, a))) return { response: fail(403, "forbidden", "Your role does not allow this.") };
  return { staff, ip };
}
