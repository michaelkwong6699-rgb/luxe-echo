import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/lib/i18n/navigation";
import { BRAND } from "@/lib/brand";
import { Button } from "@/components/ui/button";
import { MediaImage } from "@/components/shop/media-image";
import { ProductCard } from "@/components/shop/product-card";
import { Reveal } from "@/components/shop/reveal";
import { SectionHeading } from "@/components/shop/section-heading";
import { EchoMark } from "@/components/shop/echo-mark";
import { placeholderUrl } from "@/modules/cms/placeholder";
import { getFeaturedReviews, getNewArrivals } from "@/modules/catalog/service";
import type { Metadata } from "next";
import { alternates, jsonLd } from "@/lib/seo";

// Rendered on demand and cached for 5 minutes (ISR); tag-based invalidation arrives with the admin in M4.
export const revalidate = 300;
// Cached on first visit (ISR, DESIGN.md §10); nothing is prebuilt, so the build needs no database.
export async function generateStaticParams() {
  return [];
}

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  return { alternates: alternates(locale, "") };
}

const HERO_IMAGE = placeholderUrl({ kind: "tote", color: "8a4b2a", ground: "1c1915" });

const CATEGORY_TILES = [
  { key: "bags", href: "/collections/bags", image: placeholderUrl({ kind: "shoulder", color: "8a4b2a", ground: "e3d9c9" }) },
  { key: "readyToWear", href: "/collections/ready-to-wear", image: placeholderUrl({ kind: "coat", color: "b08455", ground: "ede6da" }) },
  { key: "footwear", href: "/collections/footwear", image: placeholderUrl({ kind: "loafer", color: "4b1a1c", ground: "d6cab7" }) },
] as const;

export default async function HomePage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("home");
  const [arrivals, reviews] = await Promise.all([getNewArrivals(locale, 8), getFeaturedReviews(3)]);

  const ld = {
    "@context": "https://schema.org",
    "@type": "Organization",
    name: BRAND.name,
    url: BRAND.siteUrl,
    email: BRAND.careEmail,
    slogan: BRAND.tagline,
  };

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(ld) }} />

      {/* ── Hero ───────────────────────────────────────────── */}
      <section aria-labelledby="hero-title" className="bg-ivory">
        <div className="container-luxe grid items-stretch gap-10 py-10 lg:min-h-[calc(100svh-88px)] lg:grid-cols-12 lg:gap-0 lg:py-0">
          <div className="flex flex-col justify-center lg:col-span-5 lg:pr-12">
            <p className="label-caps rise text-ink-60">{t("hero.eyebrow")}</p>
            <h1 id="hero-title" className="display rise rise-1 mt-8 text-[64px] font-light md:text-[96px] xl:text-[120px]">
              {t("hero.title")}
            </h1>
            <p className="rise rise-2 mt-8 max-w-[44ch] text-[16px] text-ink-60 md:text-[17px]">{t("hero.subtitle")}</p>
            <div className="rise rise-3 mt-12 flex flex-wrap items-center gap-8">
              <Button asChild size="lg">
                <Link href="/collections/new-arrivals">{t("hero.ctaPrimary")}</Link>
              </Button>
              <Button asChild variant="link" size="bare">
                <Link href="/pages/atelier">{t("hero.ctaSecondary")}</Link>
              </Button>
            </div>
          </div>
          <div className="relative aspect-[4/5] overflow-hidden bg-night lg:col-span-6 lg:col-start-7 lg:my-10 lg:aspect-auto">
            <MediaImage src={HERO_IMAGE} alt={t("hero.imageAlt")} width={1600} height={2000} priority sizes="(min-width: 1024px) 50vw, 100vw" />
          </div>
        </div>
      </section>

      {/* ── Promises ───────────────────────────────────────── */}
      <section aria-label={t("promises.label")} className="border-y border-line">
        <ul className="container-luxe grid grid-cols-2 lg:grid-cols-4">
          {(["delivery", "photographed", "returns", "aftercare"] as const).map((k, i) => (
            <li
              key={k}
              className={`label-caps flex min-h-24 items-center justify-center px-4 py-6 text-center text-ink-80 ${i % 2 === 1 ? "border-l border-line" : ""} ${i === 2 ? "lg:border-l lg:border-line" : ""} ${i > 1 ? "border-t border-line lg:border-t-0" : ""}`}
            >
              {t(`promises.${k}`)}
            </li>
          ))}
        </ul>
      </section>

      {/* ── Pillars ────────────────────────────────────────── */}
      <section aria-labelledby="pillars-title" className="container-luxe py-24 md:py-36">
        <h2 id="pillars-title" className="sr-only">{t("pillars.label")}</h2>
        <SectionHeading label={t("pillars.label")} />
        <div className="mt-14 grid gap-14 md:grid-cols-3 md:gap-10 lg:gap-20">
          {(["inspection", "provenance", "kept"] as const).map((k, i) => (
            <Reveal key={k} className="border-t border-ink pt-8">
              <p className="font-display text-[22px] italic text-gilt">{["I", "II", "III"][i]}.</p>
              <h3 className="display mt-6 text-[32px] md:text-[36px]">{t(`pillars.${k}.title`)}</h3>
              <p className="mt-5 text-ink-60">{t(`pillars.${k}.body`)}</p>
            </Reveal>
          ))}
        </div>
      </section>

      {/* ── New arrivals ───────────────────────────────────── */}
      <section aria-labelledby="arrivals-title" className="pb-24 md:pb-36">
        <div className="container-luxe flex items-end justify-between gap-6">
          <SectionHeading id="arrivals-title" label={t("newArrivals.label")} title={t("newArrivals.title")} />
          <Link href="/collections/new-arrivals" className="label-caps link-hair shrink-0">
            {t("newArrivals.viewAll")}
          </Link>
        </div>
        <div className="container-luxe mt-12">
          <ul
            className="no-scrollbar -mx-[var(--gutter)] flex snap-x snap-mandatory scroll-px-[var(--gutter)] gap-6 overflow-x-auto px-[var(--gutter)] md:gap-8"
            aria-label={t("newArrivals.title")}
            tabIndex={0}
          >
            {arrivals.map((p) => (
              <li key={p.slug} className="w-[72vw] shrink-0 snap-start sm:w-[42vw] lg:w-[calc((100%-6rem)/4)]">
                <ProductCard product={p} />
              </li>
            ))}
          </ul>
          <p className="label-caps mt-8 text-ink-60 lg:hidden">{t("newArrivals.scrollHint")} →</p>
        </div>
      </section>

      {/* ── Categories ─────────────────────────────────────── */}
      <section aria-labelledby="categories-title" className="container-luxe pb-24 md:pb-36">
        <h2 id="categories-title" className="sr-only">{t("categories.label")}</h2>
        <SectionHeading label={t("categories.label")} />
        <div className="mt-12 grid gap-14 md:grid-cols-3 md:gap-8">
          {CATEGORY_TILES.map((c, i) => (
            <Reveal key={c.key} className={i === 1 ? "md:mt-24" : undefined}>
              <Link href={c.href} className="group block">
                <div className="aspect-[3/4] overflow-hidden bg-bone">
                  <MediaImage
                    src={c.image}
                    alt=""
                    width={1200}
                    height={1600}
                    sizes="(min-width: 768px) 33vw, 100vw"
                    className="transition-transform duration-[var(--dur-slow)] ease-luxe-slow group-hover:scale-[1.03]"
                  />
                </div>
                <h3 className="display mt-7 text-[36px]">{t(`categories.${c.key}.title`)}</h3>
                <p className="mt-3 max-w-[42ch] text-ink-60">{t(`categories.${c.key}.body`)}</p>
                <span className="label-caps link-hair mt-5 inline-block">{t("categories.explore")}</span>
              </Link>
            </Reveal>
          ))}
        </div>
      </section>

      {/* ── Atelier (night) ────────────────────────────────── */}
      <section aria-labelledby="atelier-title" className="relative overflow-hidden bg-night text-night-ink">
        <EchoMark className="pointer-events-none absolute -right-40 top-1/2 h-[640px] w-[1024px] -translate-y-1/2 text-night-line" strokeWidth={0.25} />
        <div className="container-luxe relative grid gap-16 py-28 md:py-40 lg:grid-cols-12">
          <Reveal className="lg:col-span-6">
            <p className="label-caps text-night-muted">{t("atelier.label")}</p>
            <h2 id="atelier-title" className="display mt-8 text-[56px] font-light md:text-[88px]">
              {t("atelier.title")}
            </h2>
            <p className="measure mt-8 text-[16px] leading-[1.75] text-night-muted md:text-[17px]">{t("atelier.body")}</p>
            <Button asChild variant="outline-inverse" className="mt-12">
              <Link href="/journal">{t("atelier.cta")}</Link>
            </Button>
          </Reveal>
          <dl className="self-end lg:col-span-4 lg:col-start-9">
            {([1, 2, 3] as const).map((n) => (
              <Reveal key={n} className="flex items-baseline justify-between gap-6 border-t border-night-line py-7">
                <dt className="order-2 max-w-[22ch] text-right text-[13px] text-night-muted">{t(`atelier.stat${n}Label`)}</dt>
                <dd className="display order-1 text-[44px] text-night-ink">{t(`atelier.stat${n}Value`)}</dd>
              </Reveal>
            ))}
          </dl>
        </div>
      </section>

      {/* ── Reviews ────────────────────────────────────────── */}
      {reviews.length > 0 && (
        <section aria-labelledby="reviews-title" className="container-luxe py-24 md:py-36">
          <SectionHeading id="reviews-title" label={t("reviews.label")} title={t("reviews.title")} />
          <ul className="mt-14 grid gap-14 md:grid-cols-3 md:gap-10 lg:gap-16">
            {reviews.map((r) => (
              <Reveal as="li" key={r.id}>
                <figure>
                  {r.photo && (
                    <div className="aspect-square overflow-hidden bg-bone">
                      <MediaImage src={r.photo} alt={t("reviews.photoAlt", { product: r.productTitle })} width={1200} height={1200} sizes="(min-width: 768px) 33vw, 100vw" />
                    </div>
                  )}
                  <p className="mt-7 text-[13px] tracking-[0.3em] text-gilt" aria-label={t("reviews.ratingLabel", { rating: r.rating })}>
                    {"★".repeat(r.rating)}
                    <span className="text-line">{"★".repeat(5 - r.rating)}</span>
                  </p>
                  {r.title && <h3 className="display mt-4 text-[28px]">{r.title}</h3>}
                  <blockquote className="mt-4 text-ink-60">
                    <p>{r.body}</p>
                  </blockquote>
                  <figcaption className="mt-6 flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px]">
                    <span>{r.author}</span>
                    <span aria-hidden className="text-ink-30">·</span>
                    <Link href={`/products/${r.productSlug}`} className="link-hair text-ink-60">{r.productTitle}</Link>
                    {r.verified && <span className="label-caps w-full pt-1 text-[10px] text-ink-30">{t("reviews.verified")}</span>}
                  </figcaption>
                </figure>
              </Reveal>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
