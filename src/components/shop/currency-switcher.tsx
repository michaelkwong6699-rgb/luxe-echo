"use client";

import { useId } from "react";
import { useShop } from "./shop-provider";
import type { CurrencyCode } from "@/lib/currency";

const SYMBOL: Record<CurrencyCode, string> = { USD: "$", EUR: "€", GBP: "£", CHF: "CHF" };

export function CurrencySwitcher({ label }: { label: string }) {
  const { currency, currencies, setCurrency } = useShop();
  const id = useId();
  return (
    <span className="inline-flex items-center gap-3">
      <label htmlFor={id} className="label-caps text-night-muted">{label}</label>
      <select
        id={id}
        value={currency}
        onChange={(e) => setCurrency(e.target.value as CurrencyCode)}
        className="cursor-pointer border-0 bg-transparent text-[13px] text-night-ink focus-visible:outline-1"
      >
        {currencies.map((c) => (
          <option key={c} value={c} className="text-ink">
            {c} {SYMBOL[c]}
          </option>
        ))}
      </select>
    </span>
  );
}
