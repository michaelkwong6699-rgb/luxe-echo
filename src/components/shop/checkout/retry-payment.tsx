"use client";

import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Link } from "@/lib/i18n/navigation";
import { Button } from "@/components/ui/button";
import { PaymentOptions, usePaymentOptions, useSelectedProvider } from "./payment-options";

export function RetryPayment({ order, accessKey, country, currency, lastProvider }: { order: string; accessKey: string; country: string; currency: string; lastProvider?: string | null }) {
  const t = useTranslations("checkout");
  const locale = useLocale();
  const payment = usePaymentOptions(country, currency);
  const [provider, setProvider] = useSelectedProvider(payment.options, lastProvider);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function retry() {
    setBusy(true);
    setError(null);
    const res = await fetch("/api/v1/checkout/session", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ order, key: accessKey, locale, paymentProvider: provider ?? undefined }),
    });
    const json = await res.json().catch(() => ({}));
    if (res.ok) return window.location.assign(json.data.redirectUrl);
    setError(json?.error?.message ?? t("error"));
    setBusy(false);
  }

  return (
    <div className="mt-10">
      <PaymentOptions options={payment.options} loaded={payment.loaded} hasCountry value={provider} onChange={setProvider} />
      <div className="mt-10 flex flex-wrap items-center gap-6">
        <Button size="lg" onClick={retry} disabled={busy || !payment.loaded || !payment.options.length} data-testid="retry-payment">{t("retry")}</Button>
        <Link href="/pages/client-care" className="label-caps link-hair">{t("contactCare")}</Link>
        {error && <p role="alert" className="w-full text-[13px] text-danger">{error}</p>}
      </div>
    </div>
  );
}
