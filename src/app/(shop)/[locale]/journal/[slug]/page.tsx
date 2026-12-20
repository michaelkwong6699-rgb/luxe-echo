import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/lib/i18n/navigation";
import { BRAND } from "@/lib/brand";
import { absoluteUrl, alternates, jsonLd } from "@/lib/seo";
import { renderMarkdown } from "@/lib/markdown/render";
import { getPost } from "@/modules/cms/journal";

export const revalidate = 300;
// Cached on first visit (ISR, DESIGN.md §10); nothing is prebuilt, so the build needs no database.
export async function generateStaticParams() {
  return [];
}

type Props = { params: Promise<{ locale: string; slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, slug } = await params;
  const post = await getPost(slug, locale);
  if (!post) return {};
  return { title: post.title, description: post.excerpt ?? undefined, alternates: alternates(locale, `/journal/${slug}`), openGraph: { type: "article", title: post.title } };
}

export default async function JournalEntry({ params }: Props) {
  const { locale, slug } = await params;
  setRequestLocale(locale);
  const post = await getPost(slug, locale);
  if (!post) notFound();
  const t = await getTranslations("journal");
  const { html } = renderMarkdown(post.bodyMd);
  const date = new Intl.DateTimeFormat(locale, { dateStyle: "long", timeZone: "UTC" });
  const ld = [
    {
      "@context": "https://schema.org",
      "@type": "Article",
      headline: post.title,
      datePublished: post.publishedAt!.toISOString(),
      dateModified: post.updatedAt.toISOString(),
      author: { "@type": "Organization", name: BRAND.name },
      publisher: { "@type": "Organization", name: BRAND.name },
      mainEntityOfPage: absoluteUrl(`/${locale}/journal/${slug}`),
    },
    {
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      itemListElement: [
        { "@type": "ListItem", position: 1, name: BRAND.name, item: absoluteUrl(`/${locale}`) },
        { "@type": "ListItem", position: 2, name: t("title"), item: absoluteUrl(`/${locale}/journal`) },
        { "@type": "ListItem", position: 3, name: post.title, item: absoluteUrl(`/${locale}/journal/${slug}`) },
      ],
    },
  ];
  return (
    <div className="container-luxe pb-24 pt-16 md:pb-36 md:pt-24">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(ld) }} />
      <nav aria-label={t("breadcrumb")} className="label-caps mb-10 text-ink-60">
        <Link href="/journal" className="link-hair">{t("title")}</Link>
      </nav>
      <article lang={post.locale}>
        <p className="label-caps text-ink-60"><time dateTime={post.publishedAt!.toISOString()}>{date.format(post.publishedAt!)}</time></p>
        <h1 className="display mt-4 max-w-[18ch] text-[44px] font-light md:text-[64px]">{post.title}</h1>
        {post.excerpt && <p className="measure mt-8 text-[18px] text-ink-60">{post.excerpt}</p>}
        <div className="prose-luxe mt-12" dangerouslySetInnerHTML={{ __html: html }} />
      </article>
    </div>
  );
}
