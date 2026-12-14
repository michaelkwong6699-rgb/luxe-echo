import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/lib/i18n/navigation";
import { db } from "@/lib/db";
import { formatMoney } from "@/lib/currency";
import { requireCustomer } from "@/modules/auth/guard";
import { AccountNav } from "@/components/shop/account/account-nav";

export const metadata = { robots: { index: false } };

export default async function AccountPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const customer = await requireCustomer(locale, "/account");
  const t = await getTranslations({ locale, namespace: "account" });
  const orders = await db.order.findMany({
    where: { customerId: customer.id, status: { not: "cancelled" } },
    orderBy: { createdAt: "desc" },
    take: 50,
    include: { items: { select: { quantity: true } } },
  });
  const date = new Intl.DateTimeFormat(locale, { dateStyle: "long" });
  return (
    <>
      <h1 className="display text-[56px] font-light md:text-[72px]">{customer.firstName ? t("greeting", { name: customer.firstName }) : t("greetingAnon")}</h1>
      <AccountNav current="orders" />
      <section className="mt-12" aria-labelledby="orders-h">
        <h2 id="orders-h" className="label-caps">{t("orders")}</h2>
        {orders.length === 0 ? (
          <p className="mt-6 text-ink-60">{t("noOrders")}</p>
        ) : (
          <ul className="mt-6 divide-y divide-line border-y border-line" data-testid="account-orders">
            {orders.map((o) => (
              <li key={o.id} className="grid grid-cols-2 items-baseline gap-4 py-6 text-[14px] md:grid-cols-[1fr_1fr_1fr_auto]">
                <span className="font-display text-[20px]">{o.number}</span>
                <span className="text-ink-60">{t("orderPlaced", { date: date.format(o.createdAt) })}</span>
                <span>{t(`status.${o.status}`)} · {t("items", { count: o.items.reduce((n, i) => n + i.quantity, 0) })} · <span className="tabular">{formatMoney(o.grandTotal.toString(), o.currency, locale)}</span></span>
                <Link href={`/account/orders/${o.number}`} className="label-caps link-hair justify-self-end">{t("viewOrder")}</Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
