/**
 * Delivery destinations, regional tax and payment-method preference (DESIGN.md §7.3.1).
 * VAT rates are standard rates for DDP delivery and must be confirmed by the company's tax adviser
 * before launch; the US is shipped without sales tax until a tax engine is connected (see DECISIONS.md).
 */
export const EU = ["AT", "BE", "BG", "HR", "CY", "CZ", "DK", "EE", "FI", "FR", "DE", "GR", "HU", "IE", "IT", "LV", "LT", "LU", "MT", "NL", "PL", "PT", "RO", "SK", "SI", "ES", "SE"] as const;

export const SHIPPING_COUNTRIES = [...EU, "GB", "CH", "NO", "US", "CA", "AU", "JP", "SG", "HK", "AE"] as const;
export type ShippingCountry = (typeof SHIPPING_COUNTRIES)[number];

export const isShippingCountry = (c: string): c is ShippingCountry => (SHIPPING_COUNTRIES as readonly string[]).includes(c);
export const isEU = (c: string) => (EU as readonly string[]).includes(c);

/** Standard VAT/GST rate in basis points (2000 = 20%). */
const VAT_BP: Record<string, number> = {
  AT: 2000, BE: 2100, BG: 2000, HR: 2500, CY: 1900, CZ: 2100, DK: 2500, EE: 2400, FI: 2550, FR: 2000, DE: 1900, GR: 2400,
  HU: 2700, IE: 2300, IT: 2200, LV: 2100, LT: 2100, LU: 1700, MT: 1800, NL: 2100, PL: 2300, PT: 2300, RO: 2100, SK: 2300,
  SI: 2200, ES: 2100, SE: 2500, GB: 2000, CH: 810, NO: 2500, AU: 1000, JP: 1000, SG: 900, CA: 500,
};

export function taxRateBp(country: string): number {
  return VAT_BP[country] ?? 0;
}

/** Tax on the discounted merchandise value, rounded half-up to the minor unit. Delivery is complimentary so carries no tax. */
export function taxMinor(netMinor: bigint, country: string): bigint {
  const bp = BigInt(taxRateBp(country));
  return (netMinor * bp + 5_000n) / 10_000n;
}

export type ProviderId = "stripe" | "paypal" | "mollie" | "test";

/** Preferred PSP order for a billing country. Unconfigured providers are filtered out by the payment router. */
export function providerPreference(country: string): ProviderId[] {
  if (isEU(country)) return ["mollie", "stripe"];
  if (country === "US" || country === "CA") return ["stripe", "paypal"];
  return ["stripe", "paypal"];
}

/** 3DS: always for EU (SCA), and for any order above $3,000 everywhere (DESIGN.md §7.3.4). */
export function requiresThreeDS(country: string, usdTotalMinor: bigint): boolean {
  return isEU(country) || usdTotalMinor > 300_000n;
}
