import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { fromMinor, toMinor } from "@/lib/currency";
import { getRates } from "../catalog/service";
import { PAID_STATUSES } from "../orders/state";

/**
 * Dashboard figures (DESIGN.md §9) for the last `days` days. Money is converted to USD at today's
 * rates, so it is an indication, not accounting. Conversion is paid orders ÷ carts created.
 */
export async function dashboardStats(days = 30, now = new Date()) {
  const since = new Date(now.getTime() - days * 86_400_000);
  const dayStart = new Date(now);
  dayStart.setUTCHours(0, 0, 0, 0);
  const dayEnd = new Date(dayStart.getTime() + 86_400_000);
  const paidStatuses = [...PAID_STATUSES, "refunded"] as const;

  const [paid, carts, refundedRows, qcPending, qcAwaitingClient, review, appointments, lowStock, rates] = await Promise.all([
    db.order.findMany({ where: { createdAt: { gte: since }, status: { in: [...paidStatuses] } }, select: { grandTotal: true, currency: true } }),
    db.cart.count({ where: { createdAt: { gte: since } } }),
    db.payment.findMany({ where: { createdAt: { gte: since }, refundedAmount: { gt: 0 } }, select: { refundedAmount: true, currency: true } }),
    db.order.count({ where: { status: { in: ["paid", "qc_pending"] } } }),
    db.order.count({ where: { status: "qc_sent", qcApprovedAt: null } }),
    db.order.count({ where: { reviewRequired: true, status: { notIn: ["cancelled", "refunded"] } } }),
    db.appointment.count({ where: { startsAt: { gte: dayStart, lt: dayEnd }, status: { not: "cancelled" } } }),
    db.$queryRaw<{ id: string; sku: string; stock: number; threshold: number; product_id: string; title: string }[]>(Prisma.sql`
      SELECT v.id, v.sku, v.stock, v.low_stock_threshold AS threshold, p.id AS product_id, p.title
      FROM variants v JOIN products p ON p.id = v.product_id
      WHERE p.status = 'active' AND v.stock <= v.low_stock_threshold
      ORDER BY v.stock ASC, v.sku ASC LIMIT 12`),
    getRates().catch(() => ({}) as Record<string, string>),
  ]);

  const usd = (amount: { toString(): string }, currency: string) => {
    if (currency === "USD") return toMinor(amount.toString());
    const rate = (rates as Record<string, string>)[currency];
    return rate ? (toMinor(amount.toString()) * 10_000n) / toMinor(rate) / 100n : 0n;
  };
  const gmv = paid.reduce((n, o) => n + usd(o.grandTotal, o.currency), 0n);
  const refunded = refundedRows.reduce((n, p) => n + usd(p.refundedAmount, p.currency), 0n);
  const [openTickets, overdueTickets, appointmentsToConfirm] = await Promise.all([
    db.ticket.count({ where: { status: "open" } }),
    db.ticket.count({ where: { status: "open", slaDueAt: { lt: now } } }),
    db.appointment.count({ where: { status: "requested", startsAt: { gte: now } } }),
  ]);
  const lowStockCount = await db.variant.count({ where: { product: { status: "active" }, stock: { lte: db.variant.fields.lowStockThreshold } } });

  return {
    days,
    gmvUsd: fromMinor(gmv),
    orders: paid.length,
    averageOrderUsd: paid.length ? fromMinor(gmv / BigInt(paid.length)) : "0.00",
    conversion: carts ? paid.length / carts : null,
    refundRate: gmv > 0n ? Number(refunded) / Number(gmv) : 0,
    qcPending,
    qcAwaitingClient,
    review,
    appointments,
    appointmentsToConfirm,
    openTickets,
    overdueTickets,
    lowStockCount,
    lowStock,
  };
}
