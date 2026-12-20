import { routing } from "@/lib/i18n/routing";
import { localeSitemapXml, sitemapEntries } from "@/modules/cms/sitemap";

export const revalidate = 3600;

export async function GET(_req: Request, { params }: { params: Promise<{ file: string }> }) {
  const { file } = await params;
  const locale = /^([a-z]{2})\.xml$/.exec(file)?.[1];
  if (!locale || !(routing.locales as readonly string[]).includes(locale)) return new Response("Not found", { status: 404 });
  return new Response(localeSitemapXml(locale, await sitemapEntries()), {
    headers: { "Content-Type": "application/xml; charset=utf-8", "Cache-Control": "public, max-age=3600" },
  });
}
