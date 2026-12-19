import { fromMinor, toMinor } from "@/lib/currency";
import type { findOrderByNumber } from "./service";

/** Decimal → canonical "1234.50" string, so "0" and "0.00" compare equal. */
const dec = (d: { toString(): string }) => fromMinor(toMinor(d.toString()));

type OrderRow = NonNullable<Awaited<ReturnType<typeof findOrderByNumber>>>;

export interface Addr { firstName: string; lastName: string; company?: string; line1: string; line2?: string; city: string; region?: string; postalCode: string; country: string; phone?: string }

/** What a client may see of their order (no risk data, IPs or internal notes). */
export function toOrderDTO(o: OrderRow) {
  // Inspection photographs become visible once staff send them for approval.
  const qcVisible = o.qcPhotoStatus === "sent" || o.qcPhotoStatus === "approved";
  return {
    number: o.number,
    status: o.status,
    paymentStatus: o.paymentStatus,
    lastPaymentFailed: o.payments[0]?.status === "failed",
    createdAt: o.createdAt.toISOString(),
    email: o.email,
    currency: o.currency,
    items: o.items.map((i) => ({ title: i.title, variantName: i.variantName, quantity: i.quantity, unitPrice: dec(i.unitPrice), lineTotal: dec(i.lineTotal), qcPhotos: qcVisible ? i.qcPhotos : [] })),
    qcAwaitingApproval: o.status === "qc_sent" && !o.qcApprovedAt,
    qcApproved: Boolean(o.qcApprovedAt),
    subtotal: dec(o.subtotal),
    discountTotal: dec(o.discountTotal),
    shippingTotal: dec(o.shippingTotal),
    taxTotal: dec(o.taxTotal),
    grandTotal: dec(o.grandTotal),
    shippingAddress: o.shippingAddress as unknown as Addr,
    giftWrap: o.giftWrap,
    carrier: o.carrier,
    trackingNumber: o.trackingNumber,
    shipments: o.shipments.map((s) => ({ carrier: s.carrier, tracking: s.tracking, status: s.status, shippedAt: s.shippedAt?.toISOString() ?? null, deliveredAt: s.deliveredAt?.toISOString() ?? null })),
  };
}
export type OrderDTO = ReturnType<typeof toOrderDTO>;
