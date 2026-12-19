import { NextResponse, type NextRequest } from "next/server";
import { BRAND } from "@/lib/brand";
import { ok } from "@/lib/http/api";
import { routing } from "@/lib/i18n/routing";
import { SESSION_COOKIE, destroySession, writeSessionCookie } from "@/modules/auth/session";

/** JSON clients get `{ signedOut: true }`; the account page's plain form is redirected home. */
export async function POST(req: NextRequest) {
  await destroySession(req.cookies.get(SESSION_COOKIE)?.value);
  if (req.headers.get("content-type")?.includes("form")) {
    const locale = routing.locales.find((l) => l === req.nextUrl.searchParams.get("locale")) ?? "en";
    return writeSessionCookie(NextResponse.redirect(new URL(`/${locale}`, BRAND.siteUrl), 303), null);
  }
  return writeSessionCookie(ok({ signedOut: true }), null);
}
