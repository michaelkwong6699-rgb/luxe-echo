import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/lib/i18n/navigation";
import { routing } from "@/lib/i18n/routing";
import { BRAND } from "@/lib/brand";
import { alternates, absoluteUrl, jsonLd } from "@/lib/seo";
import { renderMarkdown } from "@/lib/markdown/render";
import { CONTENT_PAGES, contentPage, isContentSlug } from "@/content/pages";

export const dynamicParams = false;

export function generateStaticParams() {
  return routing.locales.flatMap((locale) => Object.keys(CONTENT_PAGES).map((slug) => ({ locale, slug })));
}

type Props = { params: Promise<{ locale: string; slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, slug } = await params;
  if (!isContentSlug(slug)) return {};
  const { md } = contentPage(slug, locale);
  const { title, html } = renderMarkdown(md);
  const description = html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 155);
  return { title: title ?? BRAND.name, description, alternates: alternates(locale, `/pages/${slug}`) };
}

export default async function ContentPage({ params }: Props) {
  const { locale, slug } = await params;
  if (!isContentSlug(slug)) notFound();
  setRequestLocale(locale);
  const t = await getTranslations("pages");
  const page = contentPage(slug, locale);
  const { title, html, headings } = renderMarkdown(page.md);
  const showToc = headings.filter((h) => h.level === 2).length >= 4;
  const breadcrumb = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: BRAND.name, item: absoluteUrl(`/${locale}`) },
      { "@type": "ListItem", position: 2, name: title ?? slug, item: absoluteUrl(`/${locale}/pages/${slug}`) },
    ],
  };

  return (
    <div className="container-luxe pb-24 pt-16 md:pb-36 md:pt-24">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(breadcrumb) }} />
      <nav aria-label={t("breadcrumb")} className="label-caps mb-10 text-ink-60">
        <Link href="/" className="link-hair">{BRAND.name}</Link>
        <span aria-hidden className="mx-3">/</span>
        <span aria-current="page">{title}</span>
      </nav>
      <div className="grid gap-12 lg:grid-cols-12">
        <article className="lg:col-span-8" lang={page.locale}>
          <h1 className="display text-[44px] font-light md:text-[64px]">{title}</h1>
          {page.locale !== locale && <p className="mt-6 text-[13px] text-ink-60" lang={locale}>{t("englishOnly")}</p>}
          <div className="prose-luxe mt-12" data-testid="content-body" dangerouslySetInnerHTML={{ __html: html }} />
        </article>
        {showToc && (
          <nav aria-label={t("onThisPage")} className="hidden lg:col-span-3 lg:col-start-10 lg:block">
            <p className="label-caps text-ink-60">{t("onThisPage")}</p>
            <ol className="mt-6 space-y-3 text-[14px]" lang={page.locale}>
              {headings.filter((h) => h.level === 2).map((h) => (
                <li key={h.id}><a href={`#${h.id}`} className="link-hair">{h.text}</a></li>
              ))}
            </ol>
          </nav>
        )}
      </div>
    </div>
  );
}
