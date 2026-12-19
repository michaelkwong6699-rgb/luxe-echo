import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/lib/i18n/navigation";
import { formatMoney } from "@/lib/currency";
import { verifyOrderAccess } from "@/modules/orders/access";
import { findOrderByNumber, reconcilePayment } from "@/modules/orders/service";
import { toOrderDTO } from "@/modules/orders/dto";
import { PAID_STATUSES } from "@/modules/orders/state";
import { currentCustomer } from "@/modules/auth/session";
import { Button } from "@/components/ui/button";
import { OrderStatusWatch } from "@/components/shop/checkout/order-status-watch";
import { RetryPayment } from "@/components/shop/checkout/retry-payment";
import { orderCountry } from "@/modules/checkout/service";
import { ClaimAccount } from "@/components/shop/checkout/claim-account";
import { QcApproval } from "@/components/shop/checkout/qc-approval";

export const dynamic = "force-dynamic";
export const metadata = { robots: { index: false } };

type Props = { params: Promise<{ locale: string }>; searchParams: Promise<{ order?: string; key?: string }> };

/** Order confirmation. It only reads, plus an idempotent status check with the PSP, so refreshing is always safe. */
export default async function SuccessPage({ params, searchParams }: Props) {
  const { locale } = await params;
  const { order: number, key } = await searchParams;
  setRequestLocale(locale);
  if (!number || !verifyOrderAccess(number, key)) notFound();
  await reconcilePayment(number);
  const row = await findOrderByNumber(number);
  if (!row) notFound();
  const o = toOrderDTO(row);
  const t = await getTranslations({ locale, namespace: "checkout" });
  const paid = PAID_STATUSES.includes(o.status);
  const pending = o.status === "awaiting_payment" && !o.lastPaymentFailed;
  const customer = await currentCustomer();

  return (
    <div className="container-luxe max-w-[880px] pb-32 pt-20" data-testid="order-confirmation" data-status={o.status}>
      <OrderStatusWatch pending={pending} paid={paid} />
      <p className="label-caps text-ink-60">{t("orderNumber")} <span data-testid="order-number">{o.number}</span></p>

      {paid && (
        <>
          <h1 className="display mt-4 text-[56px] md:text-[80px]">{t("successTitle")}</h1>
          <p className="mt-6 max-w-[56ch] text-[17px] leading-relaxed">{t("successBody", { number: o.number, email: o.email })}</p>
          <section className="mt-16 grid gap-10 border-t border-line pt-10 md:grid-cols-2">
            <div>
              <h2 className="label-caps">{t("successNext")}</h2>
              <ol className="mt-6 space-y-4 text-[14px] leading-relaxed text-ink-60">
                <li>01 — {t("successQc")}</li>
                <li>02 — {t("successDispatch")}</li>
              </ol>
            </div>
            <dl className="space-y-3 text-[14px]">
              {o.items.map((i) => (
                <div key={i.title + i.variantName} className="flex justify-between gap-6">
                  <dt>{i.title}{i.variantName && <span className="block text-[13px] text-ink-60">{i.variantName}{i.quantity > 1 && ` × ${i.quantity}`}</span>}</dt>
                  <dd className="tabular">{formatMoney(i.lineTotal, o.currency, locale)}</dd>
                </div>
              ))}
              {o.taxTotal !== "0.00" && <div className="flex justify-between text-ink-60"><dt>{t("tax")}</dt><dd className="tabular">{formatMoney(o.taxTotal, o.currency, locale)}</dd></div>}
              <div className="flex justify-between border-t border-line pt-3 font-medium"><dt>{t("total")}</dt><dd className="tabular" data-testid="order-total">{formatMoney(o.grandTotal, o.currency, locale)}</dd></div>
            </dl>
          </section>
          {(o.qcAwaitingApproval || o.qcApproved) && o.items.some((i) => i.qcPhotos.length > 0) && (
            <QcApproval order={o.number} accessKey={key!} approved={o.qcApproved} items={o.items} />
          )}
          {!customer && <div className="mt-16"><ClaimAccount email={o.email} /></div>}
          <Button asChild variant="outline" className="mt-12"><Link href="/collections/all">{t("continue")}</Link></Button>
        </>
      )}

      {pending && (
        <div role="status" aria-live="polite">
          <h1 className="display mt-4 text-[44px] md:text-[56px]">{t("confirming")}</h1>
          <p className="mt-6 text-ink-60">{t("confirmingBody")}</p>
        </div>
      )}

      {o.status === "awaiting_payment" && o.lastPaymentFailed && (
        <>
          <h1 className="display mt-4 text-[44px] md:text-[56px]">{t("failedTitle")}</h1>
          <p className="mt-6 text-ink-60">{t("failedBody")}</p>
          <RetryPayment order={o.number} accessKey={key!} country={orderCountry(row)} currency={row.currency} lastProvider={row.paymentProvider} />
        </>
      )}

      {o.status === "cancelled" && (
        <>
          <p className="mt-6 text-[17px]">{t("orderCancelled")}</p>
          <Button asChild className="mt-10"><Link href="/cart">{t("edit")}</Link></Button>
        </>
      )}
    </div>
  );
}
