import createMiddleware from "next-intl/middleware";
import { NextResponse, type NextRequest } from "next/server";
import { routing } from "@/lib/i18n/routing";
import { SOURCE_COOKIE, sourceFromRequest } from "@/lib/http/source";
import { COUNTRY_COOKIE, initialCountry } from "@/lib/country";

const intl = createMiddleware(routing);

/** Every request gets an id, passed to route handlers and returned to the client (DESIGN.md §10). */
function requestId(req: NextRequest) {
  const given = req.headers.get("x-request-id");
  return given && /^[\w-]{8,64}$/.test(given) ? given : crypto.randomUUID();
}

export default function middleware(req: NextRequest) {
  const id = requestId(req);
  const { pathname } = req.nextUrl;
  if (pathname.startsWith("/api/") || pathname === "/api" || pathname.startsWith("/admin")) {
    const headers = new Headers(req.headers);
    headers.set("x-request-id", id);
    const res = NextResponse.next({ request: { headers } });
    res.headers.set("x-request-id", id);
    return res;
  }
  req.headers.set("x-request-id", id);
  const res = intl(req);
  res.headers.set("x-request-id", id);
  // First touch only: an existing source is never overwritten.
  if (!req.cookies.has(SOURCE_COOKIE)) {
    const source = sourceFromRequest(req, new URL(process.env.SITE_URL ?? "https://luxeecho.com").hostname);
    if (source) res.cookies.set(SOURCE_COOKIE, source, { maxAge: 30 * 86_400, sameSite: "lax", httpOnly: true, secure: req.nextUrl.protocol === "https:", path: "/" });
  }
  if (!req.cookies.has(COUNTRY_COOKIE)) {
    const country = initialCountry(req.headers, req.nextUrl.pathname.split("/")[1]);
    if (country) res.cookies.set(COUNTRY_COOKIE, country, { maxAge: 365 * 86_400, sameSite: "lax", secure: req.nextUrl.protocol === "https:", path: "/" });
  }
  return res;
}

export const config = {
  // Shop pages (no Next internals, no files with an extension), plus the API and the admin for request ids.
  matcher: ["/((?!api|admin|_next|_vercel|.*\\..*).*)", "/api/:path*", "/admin/:path*"],
};
