import { SHIPPING_COUNTRIES } from "./regions";

/** Delivery countries with names in the page's language, sorted for display. */
export function countryOptions(locale: string) {
  const names = new Intl.DisplayNames([locale, "en"], { type: "region" });
  return SHIPPING_COUNTRIES.map((code) => ({ code, name: names.of(code) ?? code })).sort((a, b) => a.name.localeCompare(b.name, locale));
}
