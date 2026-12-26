import type { Metadata } from "next";
import { routing } from "@/lib/i18n/routing";
import { BRAND } from "@/lib/brand";

/**
 * Self-referencing canonical plus hreflang alternates for one page in every locale (DESIGN.md §10).
 * `path` is the locale-less path ("" for the home page, "/products/cadence-tote"). Every indexable
 * page sets its own: the locale layout sets none, so a page can never inherit the home page's.
 */
export function alternates(locale: string, path: string): NonNullable<Metadata["alternates"]> {
  return {
    canonical: `/${locale}${path}`,
    languages: { ...Object.fromEntries(routing.locales.map((l) => [l, `/${l}${path}`])), "x-default": `/${routing.defaultLocale}${path}` },
  };
}

/** Pages that must stay out of search results (account, bag, checkout, signed links). */
export const NOINDEX: Metadata["robots"] = { index: false, follow: false };

/** Absolute URL on the public site; absolute URLs (e.g. R2 photography) pass through. */
export function absoluteUrl(pathOrUrl: string): string {
  return /^https?:\/\//.test(pathOrUrl) ? pathOrUrl : `${BRAND.siteUrl.replace(/\/$/, "")}${pathOrUrl.startsWith("/") ? "" : "/"}${pathOrUrl}`;
}

/** JSON-LD for a <script> tag. `<` is escaped so text from the catalogue can never close the tag. */
export function jsonLd(data: unknown): string {
  return JSON.stringify(data).replace(/</g, "\\u003c").replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");
}

/** Whether SITE_URL is the real shop domain: only that is open to crawlers (robots.ts). */
export function isProductionHost(siteUrl = process.env.SITE_URL ?? "https://luxeecho.com"): boolean {
  try {
    return ["luxeecho.com", "www.luxeecho.com"].includes(new URL(siteUrl).hostname);
  } catch {
    return false;
  }
}
