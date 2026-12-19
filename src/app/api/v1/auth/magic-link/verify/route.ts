import { NextResponse, type NextRequest } from "next/server";
import { BRAND } from "@/lib/brand";
import { clientIp } from "@/lib/http/api";
import { routing } from "@/lib/i18n/routing";
import { AuthError, consumeMagicLink } from "@/modules/auth/service";
import { createSession, writeSessionCookie } from "@/modules/auth/session";

export async function GET(req: NextRequest) {
  const locale = routing.locales.find((l) => l === req.nextUrl.searchParams.get("locale")) ?? "en";
  const token = req.nextUrl.searchParams.get("token") ?? "";
  try {
    const { customer, next } = await consumeMagicLink(token);
    const session = await createSession(customer.id, { ip: clientIp(req), userAgent: req.headers.get("user-agent") });
    const dest = next.startsWith("/") && !next.startsWith("//") ? next : "/account";
    return writeSessionCookie(NextResponse.redirect(new URL(`/${locale}${dest}`, BRAND.siteUrl), 303), session);
  } catch (err) {
    if (!(err instanceof AuthError)) throw err;
    return NextResponse.redirect(new URL(`/${locale}/account/login?error=link`, BRAND.siteUrl), 303);
  }
}
