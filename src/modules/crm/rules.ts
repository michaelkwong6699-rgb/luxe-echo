import { Prisma } from "@prisma/client";
import { z } from "zod";
import { PAID_STATUSES } from "../orders/state";
import { FIELDS, OP_LABELS, RFM_SEGMENTS, type Field } from "./rule-fields";

export { FIELDS, OP_LABELS, RFM_SEGMENTS, type Field };

/**
 * Segment rule engine (DESIGN.md §8): nested AND/OR groups of conditions on a client, compiled to a
 * Prisma `where`. The same rules serve segments and automation conditions. Pure, so it is unit-tested.
 */
const conditionSchema = z
  .object({
    field: z.enum(Object.keys(FIELDS) as [Field, ...Field[]]),
    op: z.enum(["is", "is_not", "gte", "lte", "eq", "has", "has_not"]),
    value: z.union([z.string().trim().min(1).max(80), z.number().finite().min(0).max(100_000_000), z.boolean()]),
  })
  .superRefine((c, ctx) => {
    const def = FIELDS[c.field];
    if (!(def.ops as readonly string[]).includes(c.op)) ctx.addIssue({ code: "custom", path: ["op"], message: `"${OP_LABELS[c.op]}" does not apply to ${def.label}` });
    if (def.kind === "number" && typeof c.value !== "number") ctx.addIssue({ code: "custom", path: ["value"], message: "Enter a number" });
    if (def.kind === "boolean" && typeof c.value !== "boolean") ctx.addIssue({ code: "custom", path: ["value"], message: "Choose yes or no" });
    if ((def.kind === "text" || def.kind === "category") && typeof c.value !== "string") ctx.addIssue({ code: "custom", path: ["value"], message: "Enter a value" });
    if (def.kind === "enum" && !(def.options as readonly string[]).includes(String(c.value))) ctx.addIssue({ code: "custom", path: ["value"], message: "Choose a value" });
  });

export type Condition = z.infer<typeof conditionSchema>;
export interface RuleGroup {
  combinator: "and" | "or";
  rules: (Condition | RuleGroup)[];
}

const MAX_DEPTH = 3;
const MAX_RULES = 30;

export const ruleGroupSchema: z.ZodType<RuleGroup> = z.lazy(() =>
  z.object({ combinator: z.enum(["and", "or"]), rules: z.array(z.union([conditionSchema, ruleGroupSchema])).max(MAX_RULES) }),
);

/** Validates a rule tree, including depth and total size, which the recursive schema cannot express. */
export const rulesSchema = ruleGroupSchema.superRefine((g, ctx) => {
  let count = 0;
  const walk = (node: RuleGroup, depth: number) => {
    if (depth > MAX_DEPTH) ctx.addIssue({ code: "custom", message: `Groups can be nested ${MAX_DEPTH} deep at most` });
    for (const r of node.rules) {
      count++;
      if (isGroup(r)) walk(r, depth + 1);
    }
  };
  walk(g, 1);
  if (count > MAX_RULES) ctx.addIssue({ code: "custom", message: `At most ${MAX_RULES} conditions` });
});

export const EMPTY_RULES: RuleGroup = { combinator: "and", rules: [] };
export const isGroup = (r: Condition | RuleGroup): r is RuleGroup => "combinator" in r;

const DAY = 86_400_000;
const paid = { status: { in: [...PAID_STATUSES] } } satisfies Prisma.OrderWhereInput;

function condition(c: Condition, now: Date): Prisma.CustomerWhereInput {
  const n = typeof c.value === "number" ? c.value : Number(c.value);
  const s = String(c.value);
  const negate = (w: Prisma.CustomerWhereInput): Prisma.CustomerWhereInput => (c.op === "is_not" || c.op === "has_not" ? { NOT: w } : w);
  const cmp = (): Prisma.IntFilter => (c.op === "gte" ? { gte: n } : c.op === "lte" ? { lte: n } : { equals: n });
  switch (c.field) {
    case "rfm_segment":
      return c.op === "is" ? { rfmSegment: s } : { OR: [{ rfmSegment: { not: s } }, { rfmSegment: null }] };
    case "lifetime_value":
      return { lifetimeValue: c.op === "gte" ? { gte: new Prisma.Decimal(n) } : { lte: new Prisma.Decimal(n) } };
    case "order_count":
      return { orderCount: cmp() };
    case "days_since_last_order": {
      const cutoff = new Date(now.getTime() - n * DAY);
      // "At least N days" means the client has ordered, but not within the last N days.
      return c.op === "gte"
        ? { AND: [{ orders: { some: paid } }, { orders: { none: { ...paid, createdAt: { gt: cutoff } } } }] }
        : { orders: { some: { ...paid, createdAt: { gte: cutoff } } } };
    }
    case "days_since_signup": {
      const cutoff = new Date(now.getTime() - n * DAY);
      return { createdAt: c.op === "gte" ? { lte: cutoff } : { gte: cutoff } };
    }
    case "category":
      return negate({ orders: { some: { ...paid, items: { some: { variant: { product: { category: { slug: s } } } } } } } });
    case "country": {
      const code = s.toUpperCase();
      return negate({ OR: [{ addresses: { some: { country: code } } }, { orders: { some: { shippingAddress: { path: ["country"], equals: code } } } }] });
    }
    case "locale":
      return negate({ locale: s });
    case "tag":
      return negate({ tags: { has: s.toLowerCase() } });
    case "accepts_marketing":
      return { acceptsMarketing: c.value === true };
    case "source":
      return c.op === "is" ? { source: { equals: s, mode: "insensitive" } } : { OR: [{ source: null }, { NOT: { source: { equals: s, mode: "insensitive" } } }] };
  }
}

/** Compiles a rule tree to a `where` over live clients. An empty group matches every client. */
export function compileRules(group: RuleGroup, now = new Date()): Prisma.CustomerWhereInput {
  const parts = group.rules.map((r) => (isGroup(r) ? compileRules(r, now) : condition(r, now)));
  const tree: Prisma.CustomerWhereInput = parts.length === 0 ? {} : group.combinator === "and" ? { AND: parts } : { OR: parts };
  return tree;
}

/** The where clause for a segment or automation: live (not deleted) clients matching the rules. */
export const segmentWhere = (group: RuleGroup, now = new Date()): Prisma.CustomerWhereInput => ({ AND: [{ deletedAt: null }, compileRules(group, now)] });

/** One-line English description, for lists and the audit log. */
export function describeRules(group: RuleGroup): string {
  if (!group.rules.length) return "All clients";
  const one = (r: Condition | RuleGroup): string => {
    if (isGroup(r)) return `(${r.rules.map(one).join(` ${r.combinator.toUpperCase()} `)})`;
    const v = typeof r.value === "boolean" ? (r.value ? "yes" : "no") : String(r.value);
    return `${FIELDS[r.field].label} ${OP_LABELS[r.op]} ${v}`;
  };
  return group.rules.map(one).join(` ${group.combinator.toUpperCase()} `);
}
