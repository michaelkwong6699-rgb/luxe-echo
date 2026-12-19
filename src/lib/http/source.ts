import type { NextRequest } from "next/server";

/** First-touch attribution cookie, set by the middleware from utm_source or an external referrer. */
export const SOURCE_COOKIE = "le_src";

export function sourceFromRequest(req: { nextUrl: URL; headers: Headers }, siteHost: string): string | null {
  const utm = req.nextUrl.searchParams.get("utm_source");
  if (utm) return clean(utm);
  const ref = req.headers.get("referer");
  if (!ref) return null;
  try {
    const host = new URL(ref).hostname.replace(/^www\./, "");
    return host && host !== siteHost.replace(/^www\./, "") && host !== req.nextUrl.hostname ? clean(host) : null;
  } catch {
    return null;
  }
}

const clean = (s: string) => s.toLowerCase().replace(/[^a-z0-9._-]/g, "").slice(0, 60) || null;

export const readSource = (req: NextRequest) => clean(req.cookies.get(SOURCE_COOKIE)?.value ?? "") ?? null;
