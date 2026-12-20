"use client";

import { useLocale } from "next-intl";
import { convertMinor, formatMoney, fromMinor, toMinor } from "@/lib/currency";
import { isEU, taxMinor } from "@/modules/checkout/regions";
import { useShop } from "./shop-provider";
import { cn } from "@/lib/utils";

/**
 * Displays a USD base price in the shopper's chosen currency (DECISIONS.md, M2). For delivery in the EU the
 * price includes VAT at the delivery country's rate (DESIGN.md §10), computed the same way as at checkout.
 */
export function usePriceFormat() {
  const { currency, rates, country } = useShop();
  const locale = useLocale();
  const rate = currency === "USD" ? "1" : rates[currency];
  const inclVat = !!country && isEU(country);
  return {
    inclVat,
    country,
    format(amount: string) {
      if (!rate) return formatMoney(amount, "USD", locale);
      const minor = convertMinor(toMinor(amount), rate, currency);
      return formatMoney(fromMinor(inclVat ? minor + taxMinor(minor, country!) : minor), currency, locale);
    },
    currency: rate ? currency : "USD",
    countryName: country ? (new Intl.DisplayNames([locale], { type: "region" }).of(country) ?? country) : null,
  };
}

export function Price({ amount, className, prefix }: { amount: string; className?: string; prefix?: string }) {
  const { format, currency, inclVat } = usePriceFormat();
  return (
    <span className={cn("tabular", className)} data-currency={currency} data-incl-vat={inclVat || undefined}>
      {prefix}
      {format(amount)}
    </span>
  );
}
