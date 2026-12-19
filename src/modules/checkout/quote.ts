import { convertMinor, fromMinor, type Rates } from "@/lib/currency";
import { discountMinor, type DiscountRule } from "../ordering/pricing";
import { taxMinor } from "./regions";

export interface QuoteLineInput {
  variantId: string;
  title: string;
  variantName: string | null;
  sku: string;
  quantity: number;
  usdUnitMinor: bigint;
}

export interface Quote {
  currency: string;
  lines: (Omit<QuoteLineInput, "usdUnitMinor"> & { unitMinor: bigint; lineMinor: bigint })[];
  subtotalMinor: bigint;
  discountMinor: bigint;
  shippingMinor: bigint;
  taxMinor: bigint;
  totalMinor: bigint;
  usdTotalMinor: bigint;
  taxRateLabel: string | null;
}

/**
 * Prices an order in the client's currency. Each unit price is converted exactly as the shop displays it
 * (DECISIONS.md, M2), then discount and tax are applied to the converted amounts, so the total charged
 * equals what the client has seen. Delivery is complimentary.
 */
export function buildQuote(lines: QuoteLineInput[], currency: string, rates: Rates, country: string, discount: DiscountRule | null, toMinor: (s: string) => bigint): Quote {
  const rate = currency === "USD" ? "1" : rates[currency as keyof Rates];
  if (!rate) throw new Error(`No FX rate for ${currency}`);
  const priced = lines.map(({ usdUnitMinor, ...l }) => {
    const unitMinor = convertMinor(usdUnitMinor, rate, currency);
    return { ...l, unitMinor, lineMinor: unitMinor * BigInt(l.quantity) };
  });
  const subtotal = priced.reduce((s, l) => s + l.lineMinor, 0n);
  const off = discountMinor(subtotal, discount, toMinor);
  const tax = taxMinor(subtotal - off, country);
  const total = subtotal - off + tax;
  const usdSubtotal = lines.reduce((s, l) => s + l.usdUnitMinor * BigInt(l.quantity), 0n);
  return {
    currency,
    lines: priced,
    subtotalMinor: subtotal,
    discountMinor: off,
    shippingMinor: 0n,
    taxMinor: tax,
    totalMinor: total,
    usdTotalMinor: usdSubtotal - discountMinor(usdSubtotal, discount, toMinor),
    taxRateLabel: tax > 0n ? country : null,
  };
}

export const quoteToDTO = (q: Quote) => ({
  currency: q.currency,
  lines: q.lines.map((l) => ({ variantId: l.variantId, title: l.title, variantName: l.variantName, quantity: l.quantity, unitPrice: fromMinor(l.unitMinor), lineTotal: fromMinor(l.lineMinor) })),
  subtotal: fromMinor(q.subtotalMinor),
  discountTotal: fromMinor(q.discountMinor),
  shippingTotal: fromMinor(q.shippingMinor),
  taxTotal: fromMinor(q.taxMinor),
  total: fromMinor(q.totalMinor),
});
export type QuoteDTO = ReturnType<typeof quoteToDTO>;
