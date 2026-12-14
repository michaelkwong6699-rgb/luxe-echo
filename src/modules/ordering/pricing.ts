/** Cart totals in minor units. Express delivery is complimentary (DECISIONS.md D9); tax is computed at checkout (M3). */
export interface DiscountRule {
  type: string; // "percent" | "fixed"
  value: string; // decimal
  minSubtotal: string | null;
}

export function discountMinor(subtotal: bigint, rule: DiscountRule | null, toMinor: (s: string) => bigint): bigint {
  if (!rule) return 0n;
  if (rule.minSubtotal && subtotal < toMinor(rule.minSubtotal)) return 0n;
  if (rule.type === "percent") {
    const pctMinor = toMinor(rule.value); // e.g. 10.00% → 1000
    return (subtotal * pctMinor) / 10_000n;
  }
  if (rule.type === "fixed") {
    const v = toMinor(rule.value);
    return v > subtotal ? subtotal : v;
  }
  return 0n;
}
