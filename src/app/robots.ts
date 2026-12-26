import type { MetadataRoute } from "next";
import { absoluteUrl, isProductionHost } from "@/lib/seo";
import { isPublicSite } from "@/lib/release-guard";

// Read SITE_URL at request time, not when the image is built.
export const dynamic = "force-dynamic";

/** DESIGN.md §10: keep the admin, the API and checkout out of crawlers (shop paths carry a locale). */
export default function robots(): MetadataRoute.Robots {
  // Of public sites only the real domain is crawled: the Vercel-only beta (a .vercel.app address) and staging are not.
  if (isPublicSite() && !isProductionHost()) return { rules: [{ userAgent: "*", disallow: "/" }] };
  return {
    rules: [{ userAgent: "*", allow: "/", disallow: ["/admin", "/api/", "/*/checkout", "/*/account", "/*/cart", "/*/client-care/messages/", "/*/unsubscribe"] }],
    sitemap: absoluteUrl("/sitemap.xml"),
  };
}
