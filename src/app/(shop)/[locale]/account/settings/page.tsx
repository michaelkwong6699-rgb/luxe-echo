import { getTranslations, setRequestLocale } from "next-intl/server";
import { requireCustomer } from "@/modules/auth/guard";
import { AccountNav } from "@/components/shop/account/account-nav";
import { Preferences } from "@/components/shop/account/preferences";

export const metadata = { robots: { index: false } };

export default async function SettingsPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const customer = await requireCustomer(locale, "/account/settings");
  const t = await getTranslations({ locale, namespace: "account" });
  return (
    <>
      <h1 className="display text-[56px] font-light md:text-[72px]">{t("settings")}</h1>
      <AccountNav current="settings" />
      <Preferences acceptsMarketing={customer.acceptsMarketing} />
    </>
  );
}
