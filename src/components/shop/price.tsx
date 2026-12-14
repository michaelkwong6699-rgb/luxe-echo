"use client";

import { useLocale } from "next-intl";
import { convertMinor, formatMoney, fromMinor, toMinor } from "@/lib/currency";
import { useShop } from "./shop-provider";
import { cn } from "@/lib/utils";

/** Displays a USD base price in the shopper's chosen currency (DECISIONS.md, M2). */
export function Price({ amount, className, prefix }: { amount: string; className?: string; prefix?: string }) {
  const { currency, rates } = useShop();
  const locale = useLocale();
  const rate = currency === "USD" ? "1" : rates[currency];
  const display = rate ? formatMoney(fromMinor(convertMinor(toMinor(amount), rate, currency)), currency, locale) : formatMoney(amount, "USD", locale);
  return (
    <span className={cn("tabular", className)} data-currency={rate ? currency : "USD"}>
      {prefix}
      {display}
    </span>
  );
}
