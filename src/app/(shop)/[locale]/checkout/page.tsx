import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { db } from "@/lib/db";
import { currentCustomer } from "@/modules/auth/session";
import { countryOptions } from "@/modules/checkout/countries";
import { verifyOrderAccess } from "@/modules/orders/access";
import { CheckoutForm } from "@/components/shop/checkout/checkout-form";
import { RetryPayment } from "@/components/shop/checkout/retry-payment";
import { orderCountry } from "@/modules/checkout/service";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "checkout" });
  return { title: t("title"), robots: { index: false } };
}

type Props = { params: Promise<{ locale: string }>; searchParams: Promise<{ order?: string; key?: string; cancelled?: string }> };

export default async function CheckoutPage({ params, searchParams }: Props) {
  const { locale } = await params;
  const sp = await searchParams;
  setRequestLocale(locale);
  const t = await getTranslations({ locale, namespace: "checkout" });

  // Returned from the payment page without paying: offer to try again for the same order.
  if (sp.cancelled && sp.order && verifyOrderAccess(sp.order, sp.key)) {
    const order = await db.order.findUnique({ where: { number: sp.order }, select: { status: true, currency: true, paymentProvider: true, billingAddress: true, shippingAddress: true } });
    if (order?.status === "awaiting_payment") {
      return (
        <div className="container-luxe max-w-[720px] pb-32 pt-20">
          <h1 className="display text-[44px] md:text-[56px]">{t("cancelledTitle")}</h1>
          <p className="mt-6 text-ink-60">{t("cancelledBody")}</p>
          <RetryPayment order={sp.order} accessKey={sp.key!} country={orderCountry(order)} currency={order.currency} lastProvider={order.paymentProvider} />
        </div>
      );
    }
  }

  const customer = await currentCustomer();
  const address = customer ? await db.address.findFirst({ where: { customerId: customer.id }, orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }] }) : null;
  const defaults = address
    ? Object.fromEntries(Object.entries({ firstName: address.firstName, lastName: address.lastName, company: address.company, line1: address.line1, line2: address.line2, city: address.city, region: address.region, postalCode: address.postalCode, country: address.country, phone: address.phone }).map(([k, v]) => [k, v ?? ""]))
    : customer?.firstName ? { firstName: customer.firstName, lastName: customer.lastName ?? "" } : null;

  return (
    // At least a screen tall: the bag loads in the browser, and an empty bag must not pull the footer up into view (CLS).
    <div className="container-luxe min-h-svh pb-24 pt-16 md:pb-36 md:pt-24">
      <h1 className="display text-[56px] font-light md:text-[80px]">{t("title")}</h1>
      <CheckoutForm countries={countryOptions(locale)} customer={customer ? { email: customer.email } : null} defaultAddress={defaults} />
    </div>
  );
}
