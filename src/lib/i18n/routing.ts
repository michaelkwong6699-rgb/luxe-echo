import { defineRouting } from "next-intl/routing";

export const locales = ["en", "de", "fr", "es", "it", "nl"] as const;
export type Locale = (typeof locales)[number];

export const routing = defineRouting({
  locales,
  defaultLocale: "en",
  localePrefix: "always",
  localeCookie: { name: "LE_LOCALE", maxAge: 60 * 60 * 24 * 365 },
});
