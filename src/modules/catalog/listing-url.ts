/**
 * URL helpers for listing pages, shared with client components. Kept apart from listing.ts so the
 * browser bundle does not carry the query schema's validator (zod), only these few functions.
 */
import type { ListingQuery } from "./listing";

export const SORTS = ["featured", "newest", "price-asc", "price-desc"] as const;
export type Sort = (typeof SORTS)[number];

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
