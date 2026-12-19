import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { toCsv } from "@/lib/csv";
import { fromMinor, toMinor } from "@/lib/currency";

/**
 * Orders CSV (export only: orders are created by checkout and payment, never by a file). One row per order;
 * items are "SKU×quantity" joined by "|". Amounts are exact decimal strings, so re-reading the file loses nothing.
 */
export const ORDER_CSV_COLUMNS = [
  "number", "created_at", "status", "payment_status", "fulfillment_status", "email", "name", "country", "currency",
  "subtotal", "discount_total", "shipping_total", "tax_total", "grand_total", "refunded", "payment_provider", "items", "carrier", "tracking", "risk_score", "review_required",
] as const;

export async function exportOrdersCsv(where: Prisma.OrderWhereInput = {}) {
  const orders = await db.order.findMany({ where, orderBy: { createdAt: "asc" }, include: { items: true, payments: true }, take: 50_000 });
  return toCsv(ORDER_CSV_COLUMNS, orders.map((o) => {
    const a = o.shippingAddress as { firstName?: string; lastName?: string; country?: string };
    const refunded = fromMinor(o.payments.reduce((n, p) => n + toMinor(p.refundedAmount.toString()), 0n));
    return [
      o.number, o.createdAt.toISOString(), o.status, o.paymentStatus, o.fulfillmentStatus, o.email, [a.firstName, a.lastName].filter(Boolean).join(" "), a.country ?? "", o.currency,
      o.subtotal.toFixed(2), o.discountTotal.toFixed(2), o.shippingTotal.toFixed(2), o.taxTotal.toFixed(2), o.grandTotal.toFixed(2), refunded, o.paymentProvider ?? "",
      o.items.map((i) => `${i.sku}×${i.quantity}`).join("|"), o.carrier ?? "", o.trackingNumber ?? "", o.riskScore, o.reviewRequired ? "yes" : "no",
    ];
  }));
}
