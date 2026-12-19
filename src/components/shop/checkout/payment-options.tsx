"use client";

import { useEffect, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { cn } from "@/lib/utils";
import type { PaymentOption } from "@/modules/payments/types";
import type { ProviderId } from "@/modules/checkout/regions";

/** Loads the payment options for a billing country and currency (region order from the payment settings). */
export function usePaymentOptions(country: string, currency: string) {
  const [state, setState] = useState<{ key: string; options: PaymentOption[] } | null>(null);
  const key = `${country}:${currency}`;
  useEffect(() => {
    if (!country) return;
    let live = true;
    void fetch("/api/v1/checkout/payment-options", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ country, currency }) })
      .then((r) => (r.ok ? r.json() : { data: [] }))
      .then((j: { data: PaymentOption[] }) => live && setState({ key, options: j.data ?? [] }))
      .catch(() => live && setState({ key, options: [] }));
    return () => {
      live = false;
    };
  }, [country, currency, key]);
  const loaded = !!country && state?.key === key;
  return { options: loaded ? state!.options : [], loaded };
}

/** Keeps a selection valid: the first option unless the current one is still offered. */
export function useSelectedProvider(options: PaymentOption[], preferred?: string | null) {
  const [selected, setSelected] = useState<ProviderId | null>(null);
  useEffect(() => {
    setSelected((cur) => {
      const ids = options.map((o) => o.provider);
      if (cur && ids.includes(cur)) return cur;
      if (preferred && ids.includes(preferred as ProviderId)) return preferred as ProviderId;
      return ids[0] ?? null;
    });
  }, [options, preferred]);
  return [selected, setSelected] as const;
}

export function PaymentOptions({
  options,
  loaded,
  hasCountry,
  value,
  onChange,
}: {
  options: PaymentOption[];
  loaded: boolean;
  hasCountry: boolean;
  value: ProviderId | null;
  onChange: (id: ProviderId) => void;
}) {
  const t = useTranslations("checkout.pay");
  const locale = useLocale();
  const list = new Intl.ListFormat(locale, { style: "long", type: "disjunction" });

  if (!hasCountry) return <p className="text-[13px] text-ink-60">{t("chooseCountry")}</p>;
  if (!loaded) return <p className="text-[13px] text-ink-60" aria-live="polite">{t("loading")}</p>;
  if (!options.length) return <p role="alert" className="border border-danger/40 px-5 py-4 text-[14px] text-danger">{t("none")}</p>;

  return (
    <fieldset data-testid="payment-options">
      <legend className="label-caps mb-6">{t("legend")}</legend>
      <div className="space-y-3">
        {options.map((o) => {
          const checked = value === o.provider;
          return (
            <label
              key={o.provider}
              className={cn("flex cursor-pointer items-start gap-4 border px-5 py-4 text-[14px] transition-colors", checked ? "border-ink" : "border-line hover:border-ink-60")}
              data-testid={`payment-option-${o.provider}`}
            >
              <input type="radio" name="paymentProvider" value={o.provider} checked={checked} onChange={() => onChange(o.provider)} className="mt-1 size-4 accent-[var(--ink)]" />
              <span className="grid gap-1">
                <span>{list.format(o.methods.map((m) => t(`methods.${m}`)))}</span>
                <span className="text-[13px] text-ink-60">{t("via", { partner: t(`partners.${o.provider}`) })}</span>
                {o.methods.includes("stablecoin") && <span className="text-[13px] text-ink-60">{t("stablecoinNote")}</span>}
              </span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
