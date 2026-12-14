import { toMinor, fromMinor } from "@/lib/currency";
import * as repo from "./repo";
import type { ProductCardDTO, ReviewDTO } from "./types";

function altText(alt: unknown, locale: string, fallback: string): string {
  if (alt && typeof alt === "object") {
    const rec = alt as Record<string, unknown>;
    const v = rec[locale] ?? rec.en;
    if (typeof v === "string") return v;
  }
  return fallback;
}

export function toCard(p: repo.ProductWithCard, locale = "en"): ProductCardDTO {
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
    price: fromMinor(min),
    currency: p.variants[0]?.currency ?? "USD",
    colourCount: swatches.length,
    swatches,
    image: img(primary),
    hoverImage: img(secondary),
    soldOut: p.variants.every((v) => v.stock <= 0),
  };
}

export async function getNewArrivals(locale: string, take = 8): Promise<ProductCardDTO[]> {
  const rows = await repo.findActiveProductsInCollection("new-arrivals", take);
  return rows.map((r) => toCard(r, locale));
}

export async function getCategoryFeatures(locale: string) {
  const slugs = ["bags", "ready-to-wear", "footwear"] as const;
  const rows = await Promise.all(slugs.map((s) => repo.findCategoryFeature(s)));
  return slugs.map((slug, i) => ({ slug, product: rows[i] ? toCard(rows[i], locale) : null }));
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
