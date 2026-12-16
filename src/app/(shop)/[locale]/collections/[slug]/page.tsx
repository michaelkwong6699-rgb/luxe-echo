import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/lib/i18n/navigation";
import { routing } from "@/lib/i18n/routing";
import { BRAND } from "@/lib/brand";
import { getListing } from "@/modules/catalog/service";
import { listingUrl, type ListingQuery } from "@/modules/catalog/listing";
import { ProductCard } from "@/components/shop/product-card";
import { FilterPanel } from "@/components/shop/listing/filter-panel";
import { SortSelect } from "@/components/shop/listing/sort-select";
import { Button } from "@/components/ui/button";

type Props = {
  params: Promise<{ locale: string; slug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const { locale, slug } = await params;
  const { scope } = await getListing(slug, await searchParams, locale);
  const t = await getTranslations({ locale, namespace: "listing" });
  return {
    title: scope.title,
    description: scope.description ?? t("metaDescription", { title: scope.title }),
    alternates: {
      canonical: `/${locale}/collections/${slug}`,
      languages: Object.fromEntries(routing.locales.map((l) => [l, `/${l}/collections/${slug}`])),
    },
  };
}

/** Links that only change this listing's query are plain anchors (full page load): see listingUrl. */
const href = (locale: string, slug: string, q: Partial<ListingQuery>) => listingUrl(locale, `/collections/${slug}`, q);

export default async function CollectionPage({ params, searchParams }: Props) {
  const { locale, slug } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("listing");
  const { scope, query, items, total, page, pageCount, facets } = await getListing(slug, await searchParams, locale);

  const chips = [
    ...query.category.map((v) => ({ key: "category" as const, v, label: t(`categories.${v}` as never) })),
    ...query.size.map((v) => ({ key: "size" as const, v, label: `${t("size")} ${v}` })),
    ...query.color.map((v) => ({ key: "color" as const, v, label: v })),
    ...query.price.map((v) => ({ key: "price" as const, v, label: t(`priceBands.${v}` as never) })),
  ];

  const breadcrumbLd = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: BRAND.name, item: `${BRAND.siteUrl}/${locale}` },
      { "@type": "ListItem", position: 2, name: scope.title, item: `${BRAND.siteUrl}/${locale}/collections/${slug}` },
    ],
  };

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbLd) }} />
      <header className="container-luxe pb-12 pt-16 md:pb-16 md:pt-24">
        <nav aria-label={t("breadcrumb")} className="label-caps text-ink-60">
          <Link href="/" className="link-hair">{BRAND.name}</Link>
          <span aria-hidden className="mx-3">/</span>
          <span aria-current="page">{scope.title}</span>
        </nav>
        <h1 className="display mt-8 text-[56px] font-light md:text-[88px]">{scope.title}</h1>
        {scope.description && <p className="measure mt-5 text-ink-60">{scope.description}</p>}
      </header>

      <div className="sticky top-[72px] z-30 border-y border-line bg-paper/95 md:top-[88px]">
        <div className="container-luxe flex h-14 items-center justify-between gap-6">
          <div className="flex items-center gap-8">
            <FilterPanel facets={facets} query={query} total={total} showCategory={scope.kind !== "category"} />
            <span className="hidden text-[13px] text-ink-60 sm:inline" data-testid="result-count">{t("resultCount", { count: total })}</span>
          </div>
          <SortSelect query={query} />
        </div>
      </div>

      <section className="container-luxe pb-24 pt-10 md:pb-36" aria-label={t("results")}>
        {chips.length > 0 && (
          <ul className="mb-10 flex flex-wrap items-center gap-3">
            {chips.map((c) => (
              <li key={`${c.key}-${c.v}`}>
                <a
                  href={href(locale, slug, { ...query, [c.key]: (query[c.key] as string[]).filter((x) => x !== c.v), page: 1 })}
                  className="label-caps inline-flex items-center gap-2 rounded-full border border-line px-4 py-2 text-[10px] hover:border-ink"
                  aria-label={t("removeFilter", { label: c.label })}
                >
                  {c.label} <span aria-hidden>×</span>
                </a>
              </li>
            ))}
            <li>
              <a href={href(locale, slug, { sort: query.sort })} className="label-caps link-hair text-[10px] text-ink-60">{t("clear")}</a>
            </li>
          </ul>
        )}

        {items.length === 0 ? (
          <div className="flex flex-col items-start py-24">
            <p className="display text-[40px]">{t("emptyTitle")}</p>
            <p className="mt-4 text-ink-60">{t("emptyBody")}</p>
            <Button asChild variant="outline" className="mt-10">
              <a href={href(locale, slug, {})}>{t("clear")}</a>
            </Button>
          </div>
        ) : (
          <ul className="grid grid-cols-2 gap-x-4 gap-y-14 md:grid-cols-3 md:gap-x-8 lg:grid-cols-4 lg:gap-y-20" data-testid="product-grid">
            {items.map((p, i) => (
              <li key={p.slug}>
                <ProductCard product={p} priority={i < 4} />
              </li>
            ))}
          </ul>
        )}

        {pageCount > 1 && (
          <nav aria-label={t("pagination")} className="mt-20 flex items-center justify-center gap-6">
            {page > 1 && <a href={href(locale, slug, { ...query, page: page - 1 })} className="label-caps link-hair" rel="prev">{t("previous")}</a>}
            <ol className="flex gap-4">
              {Array.from({ length: pageCount }, (_, i) => i + 1).map((n) => (
                <li key={n}>
                  <a href={href(locale, slug, { ...query, page: n })} aria-current={n === page ? "page" : undefined} className="link-hair tabular text-[13px]">
                    {n}
                  </a>
                </li>
              ))}
            </ol>
            {page < pageCount && <a href={href(locale, slug, { ...query, page: page + 1 })} className="label-caps link-hair" rel="next">{t("next")}</a>}
          </nav>
        )}
      </section>
    </>
  );
}
