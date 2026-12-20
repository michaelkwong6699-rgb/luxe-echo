import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/lib/i18n/navigation";
import { formatMoney } from "@/lib/currency";
import { requireCustomer } from "@/modules/auth/guard";
import { findOrderByNumber } from "@/modules/orders/service";
import { toOrderDTO } from "@/modules/orders/dto";
import { cn } from "@/lib/utils";

export const metadata = { robots: { index: false } };

const TIMELINE = ["paid", "qc_pending", "qc_sent", "packed", "shipped", "delivered"] as const;

export default async function OrderPage({ params }: { params: Promise<{ locale: string; number: string }> }) {
  const { locale, number } = await params;
  setRequestLocale(locale);
  const customer = await requireCustomer(locale, `/account/orders/${number}`);
  const row = await findOrderByNumber(number);
  if (!row || row.customerId !== customer.id) notFound();
  const o = toOrderDTO(row);
  const t = await getTranslations({ locale, namespace: "account" });
  const tc = await getTranslations({ locale, namespace: "checkout" });
  const reached = TIMELINE.indexOf(o.status as (typeof TIMELINE)[number]);
  const money = (v: string) => formatMoney(v, o.currency, locale);
  const a = o.shippingAddress;

  return (
    <article data-testid="order-detail">
      <Link href="/account" className="label-caps link-hair text-ink-60">← {t("backToAccount")}</Link>
      <h1 className="display mt-8 text-[48px] md:text-[64px]">{o.number}</h1>
      <p className="mt-2 text-ink-60" data-testid="order-status">{t(`status.${o.status}`)}</p>

      {reached >= 0 && (
        <ol className="mt-12 grid grid-cols-3 gap-y-6 border-t border-line pt-8 md:grid-cols-6" aria-label={t("timeline")}>
          {TIMELINE.map((s, i) => (
            <li key={s} className={cn("text-[13px]", i <= reached ? "text-ink" : "text-ink-60")} aria-current={i === reached ? "step" : undefined}>
              <span className={cn("mb-3 block h-px", i <= reached ? "bg-ink" : "bg-line")} />
              {t(`status.${s}`)}
            </li>
          ))}
        </ol>
      )}

      <div className="mt-16 grid gap-16 lg:grid-cols-12">
        <section className="lg:col-span-7">
          <ul className="divide-y divide-line border-y border-line">
            {o.items.map((i) => (
              <li key={i.title + i.variantName} className="flex justify-between gap-6 py-5 text-[14px]">
                <span><span className="font-display text-[20px]">{i.title}</span><span className="block text-ink-60">{i.variantName}{i.quantity > 1 && ` × ${i.quantity}`}</span></span>
                <span className="tabular">{money(i.lineTotal)}</span>
              </li>
            ))}
          </ul>
          <dl className="mt-6 space-y-2 text-[14px]">
            <div className="flex justify-between"><dt>{tc("subtotal")}</dt><dd className="tabular">{money(o.subtotal)}</dd></div>
            {o.discountTotal !== "0.00" && <div className="flex justify-between text-ink-60"><dt>{tc("invite")}</dt><dd className="tabular">−{money(o.discountTotal)}</dd></div>}
            {o.taxTotal !== "0.00" && <div className="flex justify-between text-ink-60"><dt>{tc("tax")}</dt><dd className="tabular">{money(o.taxTotal)}</dd></div>}
            <div className="flex justify-between border-t border-line pt-3 font-medium"><dt>{tc("total")}</dt><dd className="tabular">{money(o.grandTotal)}</dd></div>
          </dl>
        </section>
        <aside className="space-y-10 text-[14px] lg:col-span-4 lg:col-start-9">
          <div>
            <h2 className="label-caps">{t("deliverTo")}</h2>
            <address className="mt-4 not-italic leading-relaxed text-ink-60">
              {a.firstName} {a.lastName}<br />{a.line1}{a.line2 && <>, {a.line2}</>}<br />{a.postalCode} {a.city}{a.region && `, ${a.region}`}<br />{a.country}
            </address>
          </div>
          {o.shipments.length > 0 && (
            <div data-testid="order-tracking">
              <h2 className="label-caps">{t("tracking")}</h2>
              {o.shipments.map((s) => (
                <p key={s.tracking} className="mt-4">{t("carrier")}: {s.carrier}<br />{t("tracking")}: <span className="tabular">{s.tracking}</span><br /><span className="text-ink-60">{t(`status.${s.deliveredAt ? "delivered" : "shipped"}`)}</span></p>
              ))}
            </div>
          )}
        </aside>
      </div>
    </article>
  );
}
