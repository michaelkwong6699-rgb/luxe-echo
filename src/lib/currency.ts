/**
 * Money helpers. Amounts are handled as decimal strings / integer minor units —
 * never as floats (DESIGN.md §0.3).
 */
export const SUPPORTED_CURRENCIES = ["USD", "EUR", "GBP", "CHF"] as const;
export type CurrencyCode = (typeof SUPPORTED_CURRENCIES)[number];

export function isCurrency(value: string): value is CurrencyCode {
  return (SUPPORTED_CURRENCIES as readonly string[]).includes(value);
}

/** "1234.5" → 123450n (minor units). Rejects more than 2 decimals. */
export function toMinor(amount: string | { toString(): string }): bigint {
  const s = amount.toString().trim();
  const m = /^(-)?(\d+)(?:\.(\d{1,2}))?$/.exec(s);
  if (!m) throw new TypeError(`Invalid money amount: ${s}`);
  const [, sign, whole = "0", frac = ""] = m;
  const minor = BigInt(whole) * 100n + BigInt(frac.padEnd(2, "0"));
  return sign ? -minor : minor;
}

export function fromMinor(minor: bigint): string {
  const neg = minor < 0n;
  const abs = neg ? -minor : minor;
  const s = `${abs / 100n}.${String(abs % 100n).padStart(2, "0")}`;
  return neg ? `-${s}` : s;
}

/**
 * Format for display. Luxury convention: no decimals when the amount is whole.
 * Uses Intl with the minor-unit amount converted exactly via string.
 */
export function formatMoney(amount: string | { toString(): string }, currency: string, locale = "en"): string {
  const minor = toMinor(amount);
  const whole = minor % 100n === 0n;
  const fmt = new Intl.NumberFormat(locale, {
    style: "currency",
    currency,
    minimumFractionDigits: whole ? 0 : 2,
    maximumFractionDigits: whole ? 0 : 2,
  });
  // Intl accepts numeric strings exactly (ES2023 "string decimal" support).
  return fmt.format(fromMinor(minor) as unknown as number);
}
