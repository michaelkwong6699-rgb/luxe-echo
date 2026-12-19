import type { NextResponse } from "next/server";
import { fail, handleError } from "@/lib/http/api";
import { StaffAuthError } from "@/modules/staff/service";

/** The password step's token lives in its own short cookie, readable only by the auth routes. */
export const MFA_COOKIE = "LE_ADMIN_MFA";

export function writeMfaCookie(res: NextResponse, token: string | null) {
  res.cookies.set(MFA_COOKIE, token ?? "", {
    httpOnly: true,
    sameSite: "strict",
    secure: process.env.SITE_URL?.startsWith("https") === true,
    path: "/api/v1/admin/auth",
    maxAge: token ? 600 : 0,
  });
  return res;
}

export function authError(err: unknown, context: string) {
  if (err instanceof StaffAuthError) return fail(err.status, err.code, err.message);
  return handleError(err, context);
}
