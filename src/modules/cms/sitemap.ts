import { db } from "@/lib/db";
import { routing } from "@/lib/i18n/routing";
import { absoluteUrl } from "@/lib/seo";
import { CONTENT_PAGES } from "@/content/pages";
import { postSlugs } from "./journal";

/**
 * Sitemaps per language (DESIGN.md §10): /sitemap.xml is an index of /sitemaps/<locale>.xml, and each
 * entry lists its other-language versions as hreflang alternates.
 */
export interface SitemapEntry {
  path: string; // locale-less, "" for the home page
  lastmod?: Date;
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export async function sitemapEntries(): Promise<SitemapEntry[]> {
  const [products, categories, collections, posts] = await Promise.all([
    db.product.findMany({ where: { status: "active" }, select: { slug: true, updatedAt: true }, orderBy: { slug: "asc" } }),
    db.category.findMany({ select: { slug: true }, orderBy: { position: "asc" } }),
    db.collection.findMany({ where: { isActive: true }, select: { slug: true }, orderBy: { slug: "asc" } }),
    postSlugs(),
  ]);
  return [
    { path: "" },
    { path: "/collections/all" },
    ...categories.map((c) => ({ path: `/collections/${c.slug}` })),
    ...collections.map((c) => ({ path: `/collections/${c.slug}` })),
    ...products.map((p) => ({ path: `/products/${p.slug}`, lastmod: p.updatedAt })),
    { path: "/client-care" },
    { path: "/client-care/appointment" },
    ...Object.entries(CONTENT_PAGES).map(([slug, p]) => ({ path: `/pages/${slug}`, lastmod: new Date(`${p.updated}T00:00:00Z`) })),
    { path: "/journal" },
    ...posts.map((p) => ({ path: `/journal/${p.slug}`, lastmod: p.updatedAt })),
  ];
}

export function sitemapIndexXml(): string {
  const items = routing.locales.map((l) => `<sitemap><loc>${esc(absoluteUrl(`/sitemaps/${l}.xml`))}</loc></sitemap>`).join("");
  return `<?xml version="1.0" encoding="UTF-8"?>\n<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${items}</sitemapindex>\n`;
}

export function localeSitemapXml(locale: string, entries: SitemapEntry[]): string {
  const urls = entries
    .map((e) => {
      const alts = [...routing.locales.map((l): [string, string] => [l, `/${l}${e.path}`]), ["x-default", `/${routing.defaultLocale}${e.path}`] as [string, string]]
        .map(([hl, href]) => `<xhtml:link rel="alternate" hreflang="${hl}" href="${esc(absoluteUrl(href))}"/>`)
        .join("");
      const lastmod = e.lastmod ? `<lastmod>${e.lastmod.toISOString()}</lastmod>` : "";
      return `<url><loc>${esc(absoluteUrl(`/${locale}${e.path}`))}</loc>${lastmod}${alts}</url>`;
    })
    .join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${urls}\n</urlset>\n`;
}
