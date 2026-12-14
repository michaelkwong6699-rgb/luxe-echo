import { useTranslations } from "next-intl";
import { Link } from "@/lib/i18n/navigation";
import { Wordmark } from "./wordmark";
import { MobileMenu } from "./mobile-menu";

const NAV = [
  { key: "bags", href: "/collections/bags" },
  { key: "readyToWear", href: "/collections/ready-to-wear" },
  { key: "footwear", href: "/collections/footwear" },
  { key: "atelier", href: "/pages/atelier" },
] as const;

export function SiteHeader() {
  const t = useTranslations("nav");
  const items = NAV.map((n) => ({ href: n.href, label: t(n.key) }));
  return (
    <header className="sticky top-0 z-40 border-b border-line bg-paper/95 backdrop-blur-[2px]">
      <a href="#main" className="label-caps sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:bg-paper focus:p-3">
        {t("skipToContent")}
      </a>
      <div className="container-luxe grid h-[72px] grid-cols-[1fr_auto_1fr] items-center md:h-[88px]">
        <nav aria-label="Primary" className="hidden lg:block">
          <ul className="flex gap-9">
            {items.map((i) => (
              <li key={i.href}>
                <Link href={i.href} className="label-caps link-hair">
                  {i.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        <div className="lg:hidden">
          <MobileMenu items={[...items, { href: "/journal", label: t("journal") }, { href: "/pages/client-care", label: t("clientCare") }]} menuLabel={t("menu")} closeLabel={t("close")} />
        </div>

        <Link href="/" aria-label={t("home")} className="justify-self-center">
          <Wordmark className="text-[19px] md:text-[23px]" />
        </Link>

        <ul className="flex items-center justify-end gap-6 md:gap-9">
          <li className="hidden md:block">
            <Link href="/search" className="label-caps link-hair">{t("search")}</Link>
          </li>
          <li className="hidden md:block">
            <Link href="/pages/client-care" className="label-caps link-hair">{t("clientCare")}</Link>
          </li>
          <li className="hidden md:block">
            <Link href="/account" className="label-caps link-hair">{t("account")}</Link>
          </li>
          <li>
            <Link href="/cart" className="label-caps link-hair">{t("bagCount", { count: 0 })}</Link>
          </li>
        </ul>
      </div>
    </header>
  );
}
