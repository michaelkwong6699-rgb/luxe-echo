import { notFound } from "next/navigation";
import { toMinor, fromMinor, type Rates } from "@/lib/currency";
import { cached, CACHE_KEYS } from "@/lib/cache";
import * as repo from "./repo";
import { applyListing, listingQuerySchema, type ListingItem } from "./listing";
import type { ImageDTO, ListingCard, ProductCardDTO, ProductDetailDTO, ReviewDTO } from "./types";

const TTL = 60;

function altText(alt: unknown, locale: string, fallback: string): string {
  if (alt && typeof alt === "object") {
    const rec = alt as Record<string, unknown>;
    const v = rec[locale] ?? rec.en;
    if (typeof v === "string") return v;
  }
  return fallback;
}

export function toCard(p: repo.ProductWithCard, locale = "en"): ListingCard {
  const prices = p.variants.map((v) => toMinor(v.price.toString()));
  const min = prices.reduce((a, b) => (b < a ? b : a), prices[0] ?? 0n);
  const swatches = [...new Set(p.variants.map((v) => v.colorHex).filter((h): h is string => !!h))];
  const primary = p.media.find((m) => m.role === "primary")?.media;
  const secondary = p.media.find((m) => m.role === "secondary")?.media;
  const img = (m: typeof primary) =>
    m ? { url: m.url, alt: altText(m.alt, locale, p.title), width: m.width, height: m.height } : null;
  return {
    slug: p.slug,
    title: p.title,
    subtitle: p.subtitle,
    line: p.collectionLine,
    category: p.category.slug,
    price: fromMinor(min),
    currency: p.variants[0]?.currency ?? "USD",
    colourCount: swatches.length,
    swatches,
    image: img(primary),
    hoverImage: img(secondary),
    soldOut: p.variants.every((v) => v.stock <= 0),
  };
}

/* ── Home ─────────────────────────────────────────────────────────── */

export async function getNewArrivals(locale: string, take = 8): Promise<ProductCardDTO[]> {
  const rows = await repo.findActiveProductsInCollection("new-arrivals", take);
  return rows.map((r) => toCard(r, locale));
}

export async function getFeaturedReviews(take = 3): Promise<ReviewDTO[]> {
  const rows = await repo.findApprovedReviewsWithPhotos(take);
  return rows.map((r) => ({
    id: r.id,
    author: r.authorName ?? "Client",
    rating: r.rating,
    title: r.title,
    body: r.body,
    photo: r.photos[0] ?? null,
    verified: r.verified,
    productTitle: r.product.title,
    productSlug: r.product.slug,
  }));
}

/* ── Listing ──────────────────────────────────────────────────────── */

export interface Scope {
  slug: string;
  kind: "all" | "category" | "collection";
  title: string;
  description: string | null;
}

type CachedItem = Omit<ListingItem<ListingCard>, "variants"> & {
  variants: { size: string | null; color: string | null; colorHex: string | null; price: string; stock: number }[];
};

async function loadScope(slug: string, locale: string): Promise<{ scope: Scope; items: CachedItem[] } | null> {
  return cached(`${CACHE_KEYS.scope(slug)}:${locale}`, TTL, async () => {
    let scope: Scope;
    let rows: repo.ProductWithCard[];
    if (slug === "all") {
      scope = { slug, kind: "all", title: "All pieces", description: null };
      rows = await repo.findAllActiveProducts();
    } else {
      const category = await repo.findCategory(slug);
      if (category) {
        scope = { slug, kind: "category", title: category.name, description: category.description };
        rows = await repo.findActiveProductsInCategory(slug);
      } else {
        const collection = await repo.findCollection(slug);
        if (!collection) return null;
        scope = { slug, kind: "collection", title: collection.title, description: collection.description };
        rows = await repo.findActiveProductsInCollection(slug);
      }
    }
    const items: CachedItem[] = rows.map((r, position) => ({
      id: r.id,
      category: r.category.slug,
      publishedAt: r.publishedAt?.getTime() ?? 0,
      position,
      card: toCard(r, locale),
      variants: r.variants.map((v) => ({ size: v.size, color: v.color, colorHex: v.colorHex, price: v.price.toString(), stock: v.stock })),
    }));
    return { scope, items };
  });
}

export async function getListing(slug: string, rawQuery: Record<string, string | string[] | undefined>, locale: string) {
  const loaded = await loadScope(slug, locale);
  if (!loaded) notFound();
  const query = listingQuerySchema.parse(rawQuery);
  const items: ListingItem<ListingCard>[] = loaded.items.map((i) => ({
    ...i,
    variants: i.variants.map((v) => ({ ...v, priceMinor: toMinor(v.price) })),
  }));
  const result = applyListing(items, query);
  return { scope: loaded.scope, query, ...result, items: result.items.map((i) => i.card) };
}

/* ── Product ──────────────────────────────────────────────────────── */

export async function getProduct(slug: string, locale: string): Promise<ProductDetailDTO | null> {
  return cached(`${CACHE_KEYS.product(slug)}:${locale}`, TTL, async () => {
    const p = await repo.findProductBySlug(slug);
    if (!p) return null;
    const colours: { name: string; hex: string }[] = [];
    for (const v of p.variants) {
      if (v.color && !colours.some((c) => c.name === v.color)) colours.push({ name: v.color, hex: v.colorHex ?? "#000000" });
    }
    const sizes = [...new Set(p.variants.map((v) => v.size).filter((s): s is string => !!s))];
    const imagesByColour: Record<string, ImageDTO[]> = {};
    for (const m of p.media) {
      const key = m.color ?? colours[0]?.name ?? "default";
      (imagesByColour[key] ??= []).push({
        url: m.media.url,
        ...(m.media.mimeType === "video/mp4" && { mimeType: m.media.mimeType }),
        alt: altText(m.media.alt, locale, p.title),
        width: m.media.width,
        height: m.media.height,
        role: m.role,
      });
    }
    const ratings = p.reviews.map((r) => r.rating);
    return {
      id: p.id,
      slug: p.slug,
      title: p.title,
      subtitle: p.subtitle,
      description: p.description,
      category: p.category,
      line: p.collectionLine,
      material: p.material,
      origin: p.origin,
      atelier: p.atelier,
      craftHours: p.craftHours,
      editionSize: p.editionSize,
      careInstructions: p.careInstructions,
      seoTitle: p.seoTitle,
      seoDescription: p.seoDescription,
      variants: p.variants.map((v) => ({
        id: v.id,
        sku: v.sku,
        size: v.size,
        color: v.color,
        colorHex: v.colorHex,
        price: v.price.toString(),
        currency: v.currency,
        stock: v.stock,
        lowStock: v.stock > 0 && v.stock <= v.lowStockThreshold,
        measurements: (v.measurements ?? {}) as Record<string, number | string>,
      })),
      colours,
      sizes,
      imagesByColour,
      rating: ratings.length ? { average: Math.round((ratings.reduce((a, b) => a + b, 0) / ratings.length) * 10) / 10, count: ratings.length } : null,
      reviews: p.reviews.map((r) => ({
        id: r.id,
        author: r.authorName ?? "Client",
        rating: r.rating,
        title: r.title,
        body: r.body,
        photo: r.photos[0] ?? null,
        verified: r.verified,
        productTitle: p.title,
        productSlug: p.slug,
      })),
    };
  });
}

export async function getRelated(productId: string, categorySlug: string, locale: string): Promise<ListingCard[]> {
  const category = await repo.findCategory(categorySlug);
  if (!category) return [];
  const rows = await repo.findRelated(productId, category.id, 4);
  return rows.map((r) => toCard(r, locale));
}

/* ── FX ───────────────────────────────────────────────────────────── */

export async function getRates(): Promise<Rates> {
  return cached(CACHE_KEYS.rates, 300, async () => {
    const rows = await repo.findRates();
    return Object.fromEntries(rows.map((r) => [r.quote, r.rate.toString()])) as Rates;
  });
}
