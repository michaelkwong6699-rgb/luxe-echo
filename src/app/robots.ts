import type { MetadataRoute } from "next";
import { absoluteUrl } from "@/lib/seo";

// Read SITE_URL at request time, not when the image is built.
export const dynamic = "force-dynamic";

/** DESIGN.md §10: keep the admin, the API and checkout out of crawlers (shop paths carry a locale). */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [{ userAgent: "*", allow: "/", disallow: ["/admin", "/api/", "/*/checkout", "/*/account", "/*/cart", "/*/client-care/messages/", "/*/unsubscribe"] }],
    sitemap: absoluteUrl("/sitemap.xml"),
  };
}
