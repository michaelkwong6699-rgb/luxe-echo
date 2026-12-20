import { isShippingCountry, type ShippingCountry } from "@/modules/checkout/regions";

/**
 * The visitor's delivery country, used to show EU prices including VAT (DESIGN.md §10). Set on the first
 * visit from the CDN's country header or the language, changed in the footer, and offered as the default
 * at checkout. Prices are always charged by the delivery address entered at checkout.
 */
export const COUNTRY_COOKIE = "LE_COUNTRY";

const LOCALE_COUNTRY: Record<string, ShippingCountry> = { de: "DE", fr: "FR", es: "ES", it: "IT", nl: "NL" };

/** Country headers set by common CDNs and hosts, in order of preference. */
const GEO_HEADERS = ["cf-ipcountry", "x-vercel-ip-country", "cloudfront-viewer-country", "x-country-code"];

export function initialCountry(headers: Headers, locale: string | undefined): ShippingCountry | null {
  for (const h of GEO_HEADERS) {
    const v = headers.get(h)?.toUpperCase();
    if (v && isShippingCountry(v)) return v;
  }
  return (locale && LOCALE_COUNTRY[locale]) || null;
}

export function readCountryCookie(cookie: string): ShippingCountry | null {
  const m = cookie.match(new RegExp(`(?:^|; )${COUNTRY_COOKIE}=([A-Z]{2})`));
  return m && isShippingCountry(m[1]!) ? m[1] : null;
}
