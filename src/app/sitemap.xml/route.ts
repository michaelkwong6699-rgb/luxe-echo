import { sitemapIndexXml } from "@/modules/cms/sitemap";

// Read SITE_URL at request time, not when the image is built.
export const dynamic = "force-dynamic";

export function GET() {
  return new Response(sitemapIndexXml(), { headers: { "Content-Type": "application/xml; charset=utf-8", "Cache-Control": "public, max-age=3600" } });
}
