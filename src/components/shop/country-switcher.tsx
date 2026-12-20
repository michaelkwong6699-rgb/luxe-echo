"use client";

import { useId, useMemo, useSyncExternalStore } from "react";
import { useLocale } from "next-intl";
import { SHIPPING_COUNTRIES, type ShippingCountry } from "@/modules/checkout/regions";
import { useShop } from "./shop-provider";

const noop = () => () => {};

/** Delivery country for price display: EU prices then include that country's VAT. */
export function CountrySwitcher({ label, placeholder }: { label: string; placeholder: string }) {
  const { country, setCountry } = useShop();
  const locale = useLocale();
  const id = useId();
  // Country names come from the browser's Intl data, which can differ from the server's (e.g. "Hong Kong" vs
  // "Hong Kong SAR China"), so the list is filled in after hydration rather than rendered on the server.
  const mounted = useSyncExternalStore(noop, () => true, () => false);
  const options = useMemo(() => {
    if (!mounted) return [];
    const names = new Intl.DisplayNames([locale], { type: "region" });
    return SHIPPING_COUNTRIES.map((c) => ({ code: c, name: names.of(c) ?? c })).sort((a, b) => a.name.localeCompare(b.name, locale));
  }, [locale, mounted]);
  return (
    <span className="inline-flex items-center gap-3">
      <label htmlFor={id} className="label-caps text-night-muted">{label}</label>
      <select
        id={id}
        value={country ?? ""}
        onChange={(e) => e.target.value && setCountry(e.target.value as ShippingCountry)}
        className="max-w-[11rem] cursor-pointer border-0 bg-transparent text-[13px] text-night-ink focus-visible:outline-1"
        data-testid="country-switcher"
      >
        {!country && <option value="" className="text-ink">{placeholder}</option>}
        {options.map((o) => (
          <option key={o.code} value={o.code} className="text-ink">{o.name}</option>
        ))}
      </select>
    </span>
  );
}
