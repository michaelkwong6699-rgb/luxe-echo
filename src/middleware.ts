import createMiddleware from "next-intl/middleware";
import type { NextRequest } from "next/server";
import { routing } from "@/lib/i18n/routing";
import { SOURCE_COOKIE, sourceFromRequest } from "@/lib/http/source";

const intl = createMiddleware(routing);

export default function middleware(req: NextRequest) {
  const res = intl(req);
  // First touch only: an existing source is never overwritten.
  if (!req.cookies.has(SOURCE_COOKIE)) {
    const source = sourceFromRequest(req, new URL(process.env.SITE_URL ?? "https://luxeecho.com").hostname);
    if (source) res.cookies.set(SOURCE_COOKIE, source, { maxAge: 30 * 86_400, sameSite: "lax", httpOnly: true, secure: req.nextUrl.protocol === "https:", path: "/" });
  }
  return res;
}

export const config = {
  // Skip API, admin, Next internals and files with an extension.
  matcher: ["/((?!api|admin|_next|_vercel|.*\\..*).*)"],
};
