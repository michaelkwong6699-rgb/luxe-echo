/** Brand constants — the single source of truth (DESIGN.md §0.1). Do not create variants. */
export const BRAND = {
  name: "Luxe Echo",
  wordmark: "LUXE ECHO",
  domain: "luxeecho.com",
  siteUrl: process.env.SITE_URL ?? "https://luxeecho.com",
  emailFrom: "hello@luxeecho.com",
  emailFromName: "Luxe Echo",
  careEmail: "care@luxeecho.com",
  orderPrefix: "LE-",
  statementDescriptor: "LUXEECHO",
  tagline: "Crafted to resonate.",
} as const;

/** Order number: LE-YYMM-NNNN (e.g. LE-2412-0001). */
export function formatOrderNumber(date: Date, sequence: number): string {
  if (!Number.isInteger(sequence) || sequence < 1 || sequence > 9999) {
    throw new RangeError(`Order sequence out of range: ${sequence}`);
  }
  const yy = String(date.getUTCFullYear() % 100).padStart(2, "0");
  const mm = String(date.getUTCMonth() + 1).padStart(2, "0");
  return `${BRAND.orderPrefix}${yy}${mm}-${String(sequence).padStart(4, "0")}`;
}
