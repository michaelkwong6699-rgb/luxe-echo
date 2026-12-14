import { getRequestConfig } from "next-intl/server";
import { hasLocale } from "next-intl";
import { routing } from "./routing";
import { withFallback } from "./fallback";
import en from "@/messages/en.json";

export default getRequestConfig(async ({ requestLocale }) => {
  const requested = await requestLocale;
  const locale = hasLocale(routing.locales, requested) ? requested : routing.defaultLocale;
  const messages =
    locale === "en" ? en : withFallback(en, (await import(`@/messages/${locale}.json`)).default);
  return { locale, messages };
});
