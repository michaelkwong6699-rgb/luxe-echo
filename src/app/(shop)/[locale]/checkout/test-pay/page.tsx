import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { formatMoney, fromMinor } from "@/lib/currency";
import { testModeEnabled } from "@/modules/payments/test-provider";
import { Button } from "@/components/ui/button";

export const dynamic = "force-dynamic";
export const metadata = { robots: { index: false } };

type Props = { params: Promise<{ locale: string }>; searchParams: Promise<Record<string, string | undefined>> };

/** Hosted page of the local test PSP (PAYMENTS_TEST_MODE only). */
export default async function TestPayPage({ params, searchParams }: Props) {
  if (!testModeEnabled()) notFound();
  const { locale } = await params;
  setRequestLocale(locale);
  const sp = await searchParams;
  const t = await getTranslations({ locale, namespace: "checkout" });
  if (!sp.session || !sp.order || !sp.amount || !sp.currency || !sp.success || !sp.cancel) notFound();
  return (
    <div className="container-luxe max-w-[560px] pb-32 pt-20">
      <p className="label-caps text-warn">{t("testPayTitle")}</p>
      <h1 className="display mt-4 text-[48px]">{formatMoney(fromMinor(BigInt(sp.amount)), sp.currency, locale)}</h1>
      <p className="mt-4 text-ink-60">{t("testPayBody")}</p>
      {/* A plain form so it works before (or without) JavaScript. */}
      <form method="post" action="/api/v1/checkout/test-pay" className="mt-10 flex flex-col gap-4">
        {Object.entries({ session: sp.session, order: sp.order, amount: sp.amount, currency: sp.currency, returnTo: sp.success }).map(([k, v]) => (
          <input key={k} type="hidden" name={k} value={v} />
        ))}
        <Button size="lg" name="outcome" value="paid" data-testid="test-pay-approve">{t("testPayApprove")}</Button>
        <Button size="lg" variant="outline" name="outcome" value="failed" data-testid="test-pay-decline">{t("testPayDecline")}</Button>
        <a href={sp.cancel} className="label-caps link-hair self-center text-ink-60">{t("testPayBack")}</a>
      </form>
    </div>
  );
}
