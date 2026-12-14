import { getTranslations, setRequestLocale } from "next-intl/server";
import { db } from "@/lib/db";
import { requireCustomer } from "@/modules/auth/guard";
import { countryOptions } from "@/modules/checkout/countries";
import { AccountNav } from "@/components/shop/account/account-nav";
import { AddressBook } from "@/components/shop/account/address-book";

export const metadata = { robots: { index: false } };

export default async function AddressesPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const customer = await requireCustomer(locale, "/account/addresses");
  const t = await getTranslations({ locale, namespace: "account" });
  const addresses = await db.address.findMany({ where: { customerId: customer.id }, orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }] });
  return (
    <>
      <h1 className="display text-[56px] font-light md:text-[72px]">{t("addresses")}</h1>
      <AccountNav current="addresses" />
      <AddressBook
        countries={countryOptions(locale)}
        addresses={addresses.map((a) => ({ id: a.id, isDefault: a.isDefault, lines: [`${a.firstName} ${a.lastName}`, a.company, a.line1, a.line2, `${a.postalCode} ${a.city}`, a.region, a.country].filter(Boolean) as string[] }))}
      />
    </>
  );
}
