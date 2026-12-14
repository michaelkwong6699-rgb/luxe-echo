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

export const CURRENCY_COOKIE = "LE_CURRENCY";

/** Parse a decimal rate string ("0.92") into an integer scaled by 1e8 (no floats). */
function rateToScaled(rate: string): bigint {
  const m = /^(\d+)(?:\.(\d{1,8}))?$/.exec(rate.trim());
  if (!m) throw new TypeError(`Invalid rate: ${rate}`);
  return BigInt(m[1]!) * 100_000_000n + BigInt((m[2] ?? "").padEnd(8, "0"));
}

/**
 * Convert a USD amount (minor units) into the display currency.
 * Non-USD prices are rounded UP to the next 5 major units, the way a maison sets
 * local price points (e.g. $3,200 × 0.92 = €2,944 → €2,945). DECISIONS.md, M2.
 */
export function convertMinor(usdMinor: bigint, rate: string, currency: string): bigint {
  if (currency === "USD") return usdMinor;
  const scaled = rateToScaled(rate);
  const raw = (usdMinor * scaled + 99_999_999n) / 100_000_000n; // ceil
  const step = 500n; // 5.00 in minor units
  return ((raw + step - 1n) / step) * step;
}

export type Rates = Partial<Record<CurrencyCode, string>>;
