import atelier from "./atelier";
import aftercare from "./aftercare";
import shippingReturns from "./shipping-returns";
import terms from "./terms";
import privacy from "./privacy";
import imprint from "./imprint";
import { BRAND } from "@/lib/brand";
import { fillPlaceholders } from "@/lib/markdown/render";

/**
 * Long-form pages under /pages/<slug> (DECISIONS.md, M6). English is the source; a page translated
 * later is added per locale ({ en, de, ... }) and any locale without one falls back to English.
 * Legal pages are drafts for review by the company's counsel before launch.
 */
export const CONTENT_PAGES = {
  atelier: { en: atelier, legal: false, updated: "2026-12-20" },
  aftercare: { en: aftercare, legal: false, updated: "2026-12-20" },
  "shipping-returns": { en: shippingReturns, legal: true, updated: "2026-12-20" },
  terms: { en: terms, legal: true, updated: "2026-12-20" },
  privacy: { en: privacy, legal: true, updated: "2026-12-20" },
  imprint: { en: imprint, legal: true, updated: "2026-12-20" },
} satisfies Record<string, { en: string; legal: boolean; updated: string } & Partial<Record<string, string | boolean>>>;

export type ContentSlug = keyof typeof CONTENT_PAGES;
export const isContentSlug = (s: string): s is ContentSlug => Object.hasOwn(CONTENT_PAGES, s);

/** Company details shown on the legal pages. `npm run preflight -- --live` fails while any is missing. */
export const LEGAL_ENV = {
  "legal.entity": "LEGAL_ENTITY_NAME",
  "legal.address": "LEGAL_ADDRESS",
  "legal.representative": "LEGAL_REPRESENTATIVE",
  "legal.registration": "LEGAL_REGISTRATION",
  "legal.vat": "LEGAL_VAT_ID",
} as const;

export function legalValues(env: Record<string, string | undefined> = process.env): Record<string, string> {
  return Object.fromEntries(Object.entries(LEGAL_ENV).map(([k, v]) => [k, env[v]?.trim() || "[to be provided]"]));
}

/** The page's Markdown in `locale` (or English), placeholders filled. */
export function contentPage(slug: ContentSlug, locale: string): { md: string; locale: string; updated: string } {
  const page = CONTENT_PAGES[slug] as (typeof CONTENT_PAGES)[ContentSlug] & Partial<Record<string, string>>;
  const own = locale !== "en" && typeof page[locale] === "string" ? (page[locale] as string) : null;
  const md = fillPlaceholders(own ?? page.en, {
    ...legalValues(),
    brand: BRAND.name,
    domain: BRAND.domain,
    care: `[${BRAND.careEmail}](mailto:${BRAND.careEmail})`,
    updated: page.updated,
  });
  return { md, locale: own ? locale : "en", updated: page.updated };
}
