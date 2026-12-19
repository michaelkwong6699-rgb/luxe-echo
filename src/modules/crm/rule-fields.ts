/** Field definitions for segment and automation rules. No server imports: the admin rule builder uses them too. */
export const RFM_SEGMENTS = ["champion", "loyal", "new", "at_risk", "hibernating"] as const;

export const FIELDS = {
  rfm_segment: { label: "RFM segment", kind: "enum", ops: ["is", "is_not"], options: RFM_SEGMENTS },
  lifetime_value: { label: "Lifetime value (USD)", kind: "number", ops: ["gte", "lte"] },
  order_count: { label: "Orders", kind: "number", ops: ["gte", "lte", "eq"] },
  days_since_last_order: { label: "Days since last order", kind: "number", ops: ["gte", "lte"] },
  days_since_signup: { label: "Days since joining", kind: "number", ops: ["gte", "lte"] },
  category: { label: "Bought from category", kind: "category", ops: ["is", "is_not"] },
  country: { label: "Country", kind: "text", ops: ["is", "is_not"] },
  locale: { label: "Language", kind: "enum", ops: ["is", "is_not"], options: ["en", "de", "fr", "es", "it", "nl"] },
  tag: { label: "Tag", kind: "text", ops: ["has", "has_not"] },
  accepts_marketing: { label: "Accepts marketing", kind: "boolean", ops: ["is"] },
  source: { label: "First-touch source", kind: "text", ops: ["is", "is_not"] },
} as const;

export type Field = keyof typeof FIELDS;
export const OP_LABELS: Record<string, string> = { is: "is", is_not: "is not", gte: "at least", lte: "at most", eq: "exactly", has: "has", has_not: "does not have" };

export interface RuleCondition {
  field: Field;
  op: "is" | "is_not" | "gte" | "lte" | "eq" | "has" | "has_not";
  value: string | number | boolean;
}
export interface RuleTree {
  combinator: "and" | "or";
  rules: (RuleCondition | RuleTree)[];
}
