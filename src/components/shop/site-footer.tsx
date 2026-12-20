import { useLocale, useTranslations } from "next-intl";
import { Link } from "@/lib/i18n/navigation";
import { routing } from "@/lib/i18n/routing";
import { BRAND } from "@/lib/brand";
import { Wordmark } from "./wordmark";
import { EchoMark } from "./echo-mark";
import { NewsletterForm } from "./newsletter-form";
import { CurrencySwitcher } from "./currency-switcher";
import { CountrySwitcher } from "./country-switcher";

const LANGUAGE_NAMES: Record<string, string> = {
  en: "English", de: "Deutsch", fr: "Français", es: "Español", it: "Italiano", nl: "Nederlands",
};

export function SiteFooter() {
  const t = useTranslations("footer");
  const tn = useTranslations("home.newsletter");
  const locale = useLocale();
  const year = new Date().getUTCFullYear();

  const house = [
    { href: "/pages/atelier", label: t("links.atelier") },
    { href: "/journal", label: t("links.journal") },
    { href: "/pages/aftercare", label: t("links.aftercare") },
  ];
  const help = [
    { href: "/client-care", label: t("links.clientCare") },
    { href: "/pages/shipping-returns", label: t("links.shippingReturns") },
    { href: "/pages/terms", label: t("links.terms") },
    { href: "/pages/privacy", label: t("links.privacy") },
    { href: "/pages/imprint", label: t("links.imprint") },
  ];

  return (
    <footer className="bg-night text-night-ink">
      <div className="container-luxe grid gap-16 py-24 md:grid-cols-12 md:py-32">
        <div className="md:col-span-5">
          <h2 className="display text-[40px] md:text-[52px]">{tn("title")}</h2>
          <p className="measure mt-5 text-night-muted">{tn("body")}</p>
          <NewsletterForm className="mt-10 max-w-md" />
        </div>
        <div className="md:col-span-2 md:col-start-8">
          <h3 className="label-caps text-night-muted">{t("houseTitle")}</h3>
          <ul className="mt-6 space-y-3">
            {house.map((l) => (
              <li key={l.href}>
                <Link href={l.href} className="link-hair">{l.label}</Link>
              </li>
            ))}
          </ul>
        </div>
        <div className="md:col-span-3">
          <h3 className="label-caps text-night-muted">{t("helpTitle")}</h3>
          <ul className="mt-6 space-y-3">
            {help.map((l) => (
              <li key={l.href}>
                <Link href={l.href} className="link-hair">{l.label}</Link>
              </li>
            ))}
          </ul>
          <p className="mt-8 text-[13px] text-night-muted">{t("clientCareBody")}</p>
          <a href={`mailto:${BRAND.careEmail}`} className="link-hair mt-2 inline-block text-[13px]">{BRAND.careEmail}</a>
        </div>
      </div>

      <div className="border-t border-night-line">
        <div className="container-luxe flex flex-col gap-8 py-10 md:flex-row md:items-center md:justify-between">
          <div className="flex items-center gap-5">
            <EchoMark className="h-6 w-10 text-gilt" />
            <Wordmark className="text-[15px]" />
          </div>
          <nav aria-label={t("region")} className="flex flex-wrap items-center gap-x-5 gap-y-2">
            <span className="label-caps text-night-muted">{t("language")}</span>
            {routing.locales.map((l) => (
              <Link
                key={l}
                href="/"
                locale={l}
                hrefLang={l}
                lang={l}
                aria-current={l === locale ? "page" : undefined}
                className={l === locale ? "link-hair text-[13px]" : "link-hair text-[13px] text-night-muted hover:text-night-ink"}
              >
                {LANGUAGE_NAMES[l]}
              </Link>
            ))}
            <span className="ml-4">
              <CurrencySwitcher label={t("currency")} />
            </span>
            <span className="ml-4">
              <CountrySwitcher label={t("deliverTo")} placeholder={t("chooseCountry")} />
            </span>
          </nav>
        </div>
        <div className="container-luxe flex flex-col gap-2 pb-10 text-[12px] text-night-muted md:flex-row md:justify-between">
          <p>{t("brandLine")}</p>
          <p>{t("rights", { year })}</p>
        </div>
      </div>
    </footer>
  );
}
