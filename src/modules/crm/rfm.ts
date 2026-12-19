import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { toMinor, fromMinor } from "@/lib/currency";
import { getRates } from "../catalog/service";
import { PAID_STATUSES } from "../orders/state";
import type { RFM_SEGMENTS } from "./rules";

export type RfmSegment = (typeof RFM_SEGMENTS)[number];

/**
 * RFM classification (DESIGN.md §4, §7.4), tuned to a house where a client buys a few times a year at most.
 * recencyDays: days since the last paid order; frequency: paid orders; monetaryUsd: lifetime value in USD.
 * Clients without a paid order have no segment.
 */
export function classifyRfm(recencyDays: number | null, frequency: number, monetaryUsd: number): RfmSegment | null {
  if (recencyDays === null || frequency === 0) return null;
  if (recencyDays <= 120 && (frequency >= 3 || monetaryUsd >= 10_000)) return "champion";
  if (frequency >= 2 && recencyDays <= 240) return "loyal";
  if (frequency === 1 && recencyDays <= 120) return "new";
  if (recencyDays <= 400) return "at_risk";
  return "hibernating";
}

/** Converts an amount to USD minor units at the given rates (USD per unit of the currency is 1 / rate). */
export function usdMinor(amount: { toString(): string }, currency: string, rates: Record<string, string>): bigint {
  if (currency === "USD") return toMinor(amount.toString());
  const rate = rates[currency];
  return rate ? (toMinor(amount.toString()) * 10_000n) / toMinor(rate) / 100n : 0n;
}

/**
 * Daily recalculation: order count, lifetime value in USD at today's rates (net of refunds) and RFM segment,
 * for every client. Returns the number of clients whose figures changed.
 */
export async function recalcRfm(now = new Date()) {
  const rates = (await getRates().catch(() => ({}))) as Record<string, string>;
  const orders = await db.order.findMany({
    where: { customerId: { not: null }, status: { in: [...PAID_STATUSES, "refunded"] } },
    select: { customerId: true, status: true, grandTotal: true, currency: true, createdAt: true, payments: { select: { refundedAmount: true } } },
  });
  const agg = new Map<string, { count: number; minor: bigint; last: Date }>();
  for (const o of orders) {
    const a = agg.get(o.customerId!) ?? { count: 0, minor: 0n, last: new Date(0) };
    const refunded = o.payments.reduce((n, p) => n + toMinor(p.refundedAmount.toString()), 0n);
    const net = toMinor(o.grandTotal.toString()) - refunded;
    a.minor += usdMinor(fromMinor(net > 0n ? net : 0n), o.currency, rates);
    if (o.status !== "refunded") {
      a.count++;
      if (o.createdAt > a.last) a.last = o.createdAt;
    }
    agg.set(o.customerId!, a);
  }
  const customers = await db.customer.findMany({ select: { id: true, orderCount: true, lifetimeValue: true, rfmSegment: true } });
  let changed = 0;
  for (const c of customers) {
    const a = agg.get(c.id);
    const count = a?.count ?? 0;
    const ltv = fromMinor(a?.minor ?? 0n);
    const recency = a && a.count ? Math.floor((now.getTime() - a.last.getTime()) / 86_400_000) : null;
    const segment = classifyRfm(recency, count, Number(ltv));
    if (c.orderCount !== count || c.lifetimeValue.toFixed(2) !== ltv || c.rfmSegment !== segment) {
      await db.customer.update({ where: { id: c.id }, data: { orderCount: count, lifetimeValue: ltv, rfmSegment: segment } });
      changed++;
    }
  }
  logger.info("crm.rfm_recalculated", { customers: customers.length, changed });
  return changed;
}
