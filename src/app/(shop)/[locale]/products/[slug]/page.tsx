import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/lib/i18n/navigation";
import { BRAND } from "@/lib/brand";
import { getProduct, getRelated } from "@/modules/catalog/service";
import { ProductExperience } from "@/components/shop/product/product-experience";
import { ProductCard } from "@/components/shop/product-card";
import { MediaImage } from "@/components/shop/media-image";
import { SectionHeading } from "@/components/shop/section-heading";
import { absoluteUrl, alternates, jsonLd } from "@/lib/seo";

// ISR (DESIGN.md §10): rendered on first visit, cached for 300 s, refreshed at once when the catalogue changes
// (revalidateCatalogPages). An empty list means nothing is built ahead of time; the page reads no request data.
export const revalidate = 300;
export async function generateStaticParams() {
  return [];
}

type Props = { params: Promise<{ locale: string; slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, slug } = await params;
  const p = await getProduct(slug, locale);
  if (!p) return {};
  const image = p.imagesByColour[p.colours[0]?.name ?? ""]?.[0];
  return {
    title: `${p.title} — ${p.subtitle ?? p.category.name}`,
    description: p.seoDescription ?? p.description.slice(0, 155),
    alternates: alternates(locale, `/products/${slug}`),
    openGraph: { title: p.title, description: p.seoDescription ?? undefined, images: image ? [{ url: absoluteUrl(image.url) }] : undefined },
  };
}

function Accordion({ title, children, open }: { title: string; children: React.ReactNode; open?: boolean }) {
  return (
    <details className="group border-b border-line" open={open}>
      <summary className="flex cursor-pointer list-none items-center justify-between py-6 marker:hidden">
        <span className="label-caps">{title}</span>
        <span aria-hidden className="text-[18px] font-light transition-transform duration-[var(--dur)] group-open:rotate-45">+</span>
      </summary>
      <div className="measure pb-8 text-ink-60">{children}</div>
    </details>
  );
}

export default async function ProductPage({ params }: Props) {
  const { locale, slug } = await params;
  setRequestLocale(locale);
  const [product, t] = await Promise.all([getProduct(slug, locale), getTranslations("product")]);
  if (!product) notFound();
  const related = await getRelated(product.id, product.category.slug, locale);

  const url = `${BRAND.siteUrl}/${locale}/products/${product.slug}`;
  const ld = [
    {
      "@context": "https://schema.org",
      "@type": "Product",
      name: product.title,
      description: product.description,
      sku: product.variants[0]?.sku,
      brand: { "@type": "Brand", name: BRAND.name },
      material: product.material ?? undefined,
      image: Object.values(product.imagesByColour).flat().slice(0, 4).map((i) => absoluteUrl(i.url)),
      offers: product.variants.map((v) => ({
        "@type": "Offer",
        sku: v.sku,
        price: v.price,
        priceCurrency: v.currency,
        availability: v.stock > 0 ? "https://schema.org/InStock" : "https://schema.org/OutOfStock",
        url,
      })),
      ...(product.rating && {
        aggregateRating: { "@type": "AggregateRating", ratingValue: product.rating.average, reviewCount: product.rating.count },
      }),
    },
    {
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      itemListElement: [
        { "@type": "ListItem", position: 1, name: BRAND.name, item: `${BRAND.siteUrl}/${locale}` },
        { "@type": "ListItem", position: 2, name: product.category.name, item: `${BRAND.siteUrl}/${locale}/collections/${product.category.slug}` },
        { "@type": "ListItem", position: 3, name: product.title, item: url },
      ],
    },
  ];

  const provenance = [
    product.material && [t("provenance.material"), product.material],
    product.atelier && [t("provenance.atelier"), product.atelier],
    product.origin && [t("provenance.origin"), product.origin],
    product.craftHours && [t("provenance.hours"), t("provenance.hoursValue", { hours: product.craftHours })],
    product.editionSize && [t("provenance.edition"), t("provenance.editionValue", { size: product.editionSize })],
  ].filter(Boolean) as [string, string][];

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(ld) }} />
      <div className="container-luxe pt-8 md:pt-12">
        <nav aria-label={t("breadcrumb")} className="label-caps mb-8 text-ink-60">
          <Link href="/" className="link-hair">{BRAND.name}</Link>
          <span aria-hidden className="mx-3">/</span>
          <Link href={`/collections/${product.category.slug}`} className="link-hair">{product.category.name}</Link>
          <span aria-hidden className="mx-3">/</span>
          <span aria-current="page">{product.title}</span>
        </nav>
        <ProductExperience product={product} />
      </div>

      <section className="container-luxe mt-24 grid gap-16 md:mt-36 lg:grid-cols-12" aria-label={t("details")}>
        <div className="lg:col-span-5">
          <p className="label-caps text-ink-60">{t("theStory")}</p>
          <p className="display mt-6 text-[32px] leading-[1.15] md:text-[40px]">{product.description}</p>
        </div>
        <div className="border-t border-line lg:col-span-6 lg:col-start-7">
          <Accordion title={t("provenance.title")} open>
            <dl className="divide-y divide-line">
              {provenance.map(([k, v]) => (
                <div key={k} className="grid grid-cols-[140px_1fr] gap-4 py-3 text-[14px]">
                  <dt className="text-ink">{k}</dt>
                  <dd>{v}</dd>
                </div>
              ))}
            </dl>
            <p className="mt-4 text-[13px]">{t("provenance.card")}</p>
          </Accordion>
          <Accordion title={t("inspection.title")}>
            <p>{t("inspection.body")}</p>
          </Accordion>
          <Accordion title={t("delivery.title")}>
            <p>{t("delivery.body")}</p>
          </Accordion>
          <Accordion title={t("aftercare.title")}>
            <p>{product.careInstructions ?? t("aftercare.body")}</p>
          </Accordion>
        </div>
      </section>

      <section className="container-luxe py-24 md:py-36" aria-labelledby="reviews-title">
        <div className="flex flex-wrap items-end justify-between gap-6">
          <SectionHeading id="reviews-title" label={t("reviews.label")} title={t("reviews.title")} />
          {product.rating && (
            <p className="text-[14px]">
              <span className="tracking-[0.3em] text-gilt" aria-hidden>{"★".repeat(Math.round(product.rating.average))}</span>{" "}
              <span>{t("reviews.summary", { average: product.rating.average, count: product.rating.count })}</span>
            </p>
          )}
        </div>
        {product.reviews.length === 0 ? (
          <p className="mt-10 text-ink-60">{t("reviews.empty")}</p>
        ) : (
          <ul className="mt-12 grid gap-12 md:grid-cols-2">
            {product.reviews.map((r) => (
              <li key={r.id} className="grid grid-cols-[1fr_120px] gap-6 border-t border-line pt-8">
                <div>
                  <p className="text-[13px] tracking-[0.3em] text-gilt" aria-label={t("reviews.rating", { rating: r.rating })}>{"★".repeat(r.rating)}</p>
                  {r.title && <h3 className="display mt-3 text-[26px]">{r.title}</h3>}
                  <p className="mt-3 text-ink-60">{r.body}</p>
                  <p className="mt-5 text-[13px]">
                    {r.author}
                    {r.verified && <span className="label-caps ml-3 text-[10px] text-ink-60">{t("reviews.verified")}</span>}
                  </p>
                </div>
                {r.photo && (
                  <div className="aspect-square overflow-hidden bg-bone">
                    <MediaImage src={r.photo} alt={t("reviews.photoAlt", { product: product.title })} width={600} height={600} sizes="120px" />
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      {related.length > 0 && (
        <section className="container-luxe pb-24 md:pb-36" aria-labelledby="related-title">
          <SectionHeading id="related-title" label={t("related.label")} title={t("related.title")} />
          <ul className="mt-12 grid grid-cols-2 gap-x-4 gap-y-12 md:gap-x-8 lg:grid-cols-4">
            {related.map((p) => (
              <li key={p.slug}>
                <ProductCard product={p} />
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
