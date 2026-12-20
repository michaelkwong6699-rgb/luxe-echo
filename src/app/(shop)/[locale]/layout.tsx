import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { notFound } from "next/navigation";
import { NextIntlClientProvider, hasLocale } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { routing } from "@/lib/i18n/routing";
import { BRAND } from "@/lib/brand";
import { SiteHeader } from "@/components/shop/site-header";
import { SiteFooter } from "@/components/shop/site-footer";
import { ShopProvider } from "@/components/shop/shop-provider";
import { CartDrawer } from "@/components/shop/cart/cart-drawer";
import { ErrorListener } from "@/components/error-listener";
import { getRates } from "@/modules/catalog/service";
import { turnstileEnabled } from "@/lib/security/turnstile";
import "../../globals.css";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "meta" });
  return {
    metadataBase: new URL(BRAND.siteUrl),
    title: { default: t("title"), template: `%s | ${BRAND.name}` },
    description: t("description"),
    openGraph: { siteName: BRAND.name, type: "website", locale },
    icons: { icon: "/favicon.svg" },
  };
}

export const viewport: Viewport = { themeColor: "#FBF9F4" };

export default async function ShopLayout({ children, params }: { children: ReactNode; params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const rates = await getRates().catch(() => ({}));

  return (
    <html lang={locale}>
      <body>
        <NextIntlClientProvider>
          <ShopProvider rates={rates} turnstileSiteKey={turnstileEnabled() ? process.env.TURNSTILE_SITE_KEY! : null}>
            <SiteHeader />
            <main id="main">{children}</main>
            <SiteFooter />
            <CartDrawer />
            <ErrorListener />
          </ShopProvider>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
