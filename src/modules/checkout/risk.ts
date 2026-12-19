/** Fraud-risk score (DESIGN.md §7.3.3). ≥ 50 holds the order for manual review before it ships. */
export const RISK_REVIEW_THRESHOLD = 50;

const DISPOSABLE_DOMAINS = new Set([
  "mailinator.com", "guerrillamail.com", "10minutemail.com", "tempmail.com", "temp-mail.org", "yopmail.com",
  "trashmail.com", "sharklasers.com", "getnada.com", "dispostable.com", "maildrop.cc", "throwawaymail.com",
]);

export interface RiskInput {
  email: string;
  shippingCountry: string;
  billingCountry: string;
  usdTotalMinor: bigint;
  isReturningCustomer: boolean;
  recentFailedPayments: number;
}

export function scoreRisk(i: RiskInput): { score: number; flags: string[] } {
  const flags: string[] = [];
  let score = 0;
  if (i.shippingCountry !== i.billingCountry) {
    score += 20;
    flags.push("country_mismatch");
  }
  const domain = i.email.split("@")[1]?.toLowerCase() ?? "";
  if (DISPOSABLE_DOMAINS.has(domain)) {
    score += 15;
    flags.push("disposable_email");
  }
  if (i.usdTotalMinor > 300_000n && !i.isReturningCustomer) {
    score += 25;
    flags.push("high_value_new_customer");
  }
  if (i.recentFailedPayments >= 2) {
    score += 20;
    flags.push("repeated_payment_failures");
  }
  return { score, flags };
}
