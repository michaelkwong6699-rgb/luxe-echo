import { db } from "@/lib/db";
import { routing } from "@/lib/i18n/routing";

/**
 * Journal entries (Post rows, Markdown bodies). A locale shows its own entries and, for any slug it has
 * not translated, the English entry. Only published entries with a publication date in the past show.
 */
export async function listPosts(locale: string) {
  const rows = await db.post.findMany({
    where: { status: "published", publishedAt: { lte: new Date() }, locale: { in: locale === routing.defaultLocale ? [locale] : [locale, routing.defaultLocale] } },
    orderBy: { publishedAt: "desc" },
    select: { slug: true, title: true, excerpt: true, publishedAt: true, locale: true },
  });
  const bySlug = new Map<string, (typeof rows)[number]>();
  for (const r of rows) if (!bySlug.has(r.slug) || r.locale === locale) bySlug.set(r.slug, r);
  return [...bySlug.values()].sort((a, b) => b.publishedAt!.getTime() - a.publishedAt!.getTime());
}

export async function getPost(slug: string, locale: string) {
  const rows = await db.post.findMany({
    where: { slug, status: "published", publishedAt: { lte: new Date() }, locale: { in: [locale, routing.defaultLocale] } },
    select: { slug: true, title: true, excerpt: true, bodyMd: true, publishedAt: true, updatedAt: true, locale: true },
  });
  return rows.find((r) => r.locale === locale) ?? rows[0] ?? null;
}

/** Every published slug, for the sitemap. */
export async function postSlugs() {
  const rows = await db.post.findMany({ where: { status: "published", publishedAt: { lte: new Date() } }, select: { slug: true, updatedAt: true }, distinct: ["slug"] });
  return rows;
}
