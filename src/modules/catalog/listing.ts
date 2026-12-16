/**
 * Pure listing logic for collection pages: parse URL filters, filter, facet, sort, paginate.
 * Facets are computed over the collection scope with every *other* active filter applied,
 * so counts tell the client what each choice would return (DESIGN.md §6).
 */
import { z } from "zod";

export const PAGE_SIZE = 24;

export const PRICE_BANDS = [
  { id: "0-1000", min: 0n, max: 100_000n },
  { id: "1000-2000", min: 100_000n, max: 200_000n },
  { id: "2000-3000", min: 200_000n, max: 300_000n },
  { id: "3000-plus", min: 300_000n, max: null },
] as const;
export type PriceBandId = (typeof PRICE_BANDS)[number]["id"];

export const SORTS = ["featured", "newest", "price-asc", "price-desc"] as const;
export type Sort = (typeof SORTS)[number];

const list = z
  .union([z.string(), z.array(z.string())])
  .optional()
  .transform((v) => (v === undefined ? [] : (Array.isArray(v) ? v : v.split(",")).map((s) => s.trim()).filter(Boolean)));

export const listingQuerySchema = z.object({
  category: list,
  size: list,
  color: list,
  price: list.transform((v) => v.filter((p): p is PriceBandId => PRICE_BANDS.some((b) => b.id === p))),
  inStock: z.union([z.literal("1"), z.literal("true")]).optional().transform((v) => v !== undefined),
  sort: z.enum(SORTS).catch("featured").default("featured"),
  page: z.coerce.number().int().min(1).max(500).catch(1).default(1),
});
export type ListingQuery = z.infer<typeof listingQuerySchema>;

export interface ListingVariant {
  size: string | null;
  color: string | null;
  colorHex: string | null;
  priceMinor: bigint;
  stock: number;
}
export interface ListingItem<T = unknown> {
  id: string;
  category: string;
  publishedAt: number;
  position: number;
  variants: ListingVariant[];
  card: T;
}

export interface FacetValue {
  value: string;
  count: number;
  hex?: string;
}
export interface Facets {
  category: FacetValue[];
  size: FacetValue[];
  color: FacetValue[];
  price: FacetValue[];
  inStock: number;
}

type FilterKey = "category" | "size" | "color" | "price" | "inStock";

function minPrice(item: ListingItem): bigint {
  return item.variants.reduce((m, v) => (v.priceMinor < m ? v.priceMinor : m), item.variants[0]?.priceMinor ?? 0n);
}

function inBand(price: bigint, bandId: string): boolean {
  const b = PRICE_BANDS.find((x) => x.id === bandId);
  return !!b && price >= b.min && (b.max === null || price < b.max);
}

/** Variants that satisfy the variant-level filters (size, colour, stock), ignoring `skip`. */
function matchingVariants(item: ListingItem, q: ListingQuery, skip?: FilterKey) {
  return item.variants.filter(
    (v) =>
      (skip === "size" || q.size.length === 0 || (v.size !== null && q.size.includes(v.size))) &&
      (skip === "color" || q.color.length === 0 || (v.color !== null && q.color.includes(v.color))) &&
      (skip === "inStock" || !q.inStock || v.stock > 0),
  );
}

function matches(item: ListingItem, q: ListingQuery, skip?: FilterKey): boolean {
  if (skip !== "category" && q.category.length > 0 && !q.category.includes(item.category)) return false;
  if (skip !== "price" && q.price.length > 0 && !q.price.some((b) => inBand(minPrice(item), b))) return false;
  return matchingVariants(item, q, skip).length > 0;
}

const SIZE_ORDER = ["XS", "S", "M", "L", "XL", "S/M", "M/L"];
function sortSizes(a: string, b: string) {
  const na = Number(a), nb = Number(b);
  if (!Number.isNaN(na) && !Number.isNaN(nb)) return na - nb;
  const rank = (x: string) => (SIZE_ORDER.includes(x) ? SIZE_ORDER.indexOf(x) : SIZE_ORDER.length);
  return rank(a) - rank(b) || a.localeCompare(b);
}

export function computeFacets(items: ListingItem[], q: ListingQuery): Facets {
  const count = (key: FilterKey, values: (i: ListingItem) => string[]) => {
    const map = new Map<string, number>();
    for (const item of items) {
      if (!matches(item, q, key)) continue;
      for (const v of new Set(values(item))) map.set(v, (map.get(v) ?? 0) + 1);
    }
    return map;
  };
  const cat = count("category", (i) => [i.category]);
  const size = count("size", (i) => matchingVariants(i, q, "size").flatMap((v) => (v.size ? [v.size] : [])));
  const hexByColor = new Map<string, string>();
  for (const i of items) for (const v of i.variants) if (v.color && v.colorHex) hexByColor.set(v.color, v.colorHex);
  const color = count("color", (i) => matchingVariants(i, q, "color").flatMap((v) => (v.color ? [v.color] : [])));
  const price = count("price", (i) => PRICE_BANDS.filter((b) => inBand(minPrice(i), b.id)).map((b) => b.id));
  const inStock = items.filter((i) => matches(i, { ...q, inStock: true }, undefined)).length;

  return {
    category: [...cat].map(([value, c]) => ({ value, count: c })),
    size: [...size].sort(([a], [b]) => sortSizes(a, b)).map(([value, c]) => ({ value, count: c })),
    color: [...color].sort(([a], [b]) => a.localeCompare(b)).map(([value, c]) => ({ value, count: c, hex: hexByColor.get(value) })),
    price: PRICE_BANDS.filter((b) => price.has(b.id)).map((b) => ({ value: b.id, count: price.get(b.id)! })),
    inStock,
  };
}

export function applyListing<T>(items: ListingItem<T>[], q: ListingQuery) {
  const filtered = items.filter((i) => matches(i, q));
  const sorted = [...filtered].sort((a, b) => {
    switch (q.sort) {
      case "newest":
        return b.publishedAt - a.publishedAt;
      case "price-asc":
        return Number(minPrice(a) - minPrice(b));
      case "price-desc":
        return Number(minPrice(b) - minPrice(a));
      default:
        return a.position - b.position;
    }
  });
  const total = sorted.length;
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const page = Math.min(q.page, pageCount);
  return {
    items: sorted.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE),
    total,
    page,
    pageCount,
    facets: computeFacets(items, q),
  };
}

/** Serialise a query back to URL params (only non-defaults), for shareable links. */
export function toSearchParams(q: Partial<ListingQuery>): URLSearchParams {
  const sp = new URLSearchParams();
  for (const key of ["category", "size", "color", "price"] as const) {
    const v = q[key];
    if (v && v.length) sp.set(key, v.join(","));
  }
  if (q.inStock) sp.set("inStock", "1");
  if (q.sort && q.sort !== "featured") sp.set("sort", q.sort);
  if (q.page && q.page > 1) sp.set("page", String(q.page));
  return sp;
}

/**
 * Full URL of a listing with the given query, locale prefix included.
 * Listing pages change their query with a normal page load rather than a client-side
 * transition: Next.js 15 can leave a same-route, new-search-params transition suspended
 * forever (see DECISIONS.md, 2026-12-16). Server rendering keeps the full load fast.
 */
export function listingUrl(locale: string, pathname: string, q: Partial<ListingQuery>): string {
  const sp = toSearchParams(q);
  const path = pathname.startsWith(`/${locale}/`) || pathname === `/${locale}` ? pathname : `/${locale}${pathname}`;
  return `${path}${sp.size ? `?${sp}` : ""}`;
}
