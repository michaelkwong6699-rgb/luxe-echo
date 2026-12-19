import { randomUUID } from "node:crypto";
import { Prisma, type OrderStatus } from "@prisma/client";
import { z } from "zod";
import { db } from "@/lib/db";
import { BRAND } from "@/lib/brand";
import { fromMinor, toMinor } from "@/lib/currency";
import { AdminError } from "@/lib/http/admin-error";
import { logger } from "@/lib/logger";
import { EXT, putObject } from "@/lib/storage";
import { readImageUpload } from "../catalog/media-admin";
import { queueEmail } from "../email/service";
import { getProvider } from "../payments/router";
import { PaymentRejectedError, TechnicalPaymentError } from "../payments/types";
import { audit } from "../staff/audit";
import { OrderTransitionError, orderUrl, transitionOrder } from "./service";
import { PAID_STATUSES, canTransition } from "./state";

/** Admin order operations (DESIGN.md §9): timeline, status moves, QC photos, split shipping, refunds, price changes. */
export interface Actor {
  id: string;
  ip: string | null;
}
type Tx = Prisma.TransactionClient;

const money = z.string().trim().regex(/^\d{1,10}(\.\d{1,2})?$/, "Use an amount like 120 or 120.00");
const reason = z.string().trim().min(3, "Give a short reason.").max(500);

export const ORDER_FILTERS = ["all", "review", "qc", "to_ship", "unpaid"] as const;

export async function listOrders(opts: { q?: string; status?: OrderStatus; filter?: (typeof ORDER_FILTERS)[number]; page: number; perPage?: number }) {
  const perPage = opts.perPage ?? 25;
  const filter: Prisma.OrderWhereInput =
    opts.filter === "review" ? { reviewRequired: true }
    : opts.filter === "qc" ? { status: { in: ["paid", "qc_pending", "qc_sent"] } }
    : opts.filter === "to_ship" ? { status: "packed" }
    : opts.filter === "unpaid" ? { status: { in: ["pending", "awaiting_payment"] } }
    : {};
  const where: Prisma.OrderWhereInput = {
    ...filter,
    ...(opts.status && { status: opts.status }),
    ...(opts.q && { OR: [{ number: { contains: opts.q.toUpperCase() } }, { email: { contains: opts.q.toLowerCase() } }] }),
  };
  const [total, rows] = await Promise.all([
    db.order.count({ where }),
    db.order.findMany({ where, orderBy: { createdAt: "desc" }, skip: (opts.page - 1) * perPage, take: perPage, include: { _count: { select: { items: true } } } }),
  ]);
  return { total, pages: Math.max(1, Math.ceil(total / perPage)), rows };
}

export async function getOrderForAdmin(id: string) {
  const order = await db.order.findUnique({
    where: { id },
    include: {
      items: { orderBy: { createdAt: "asc" }, include: { variant: { select: { product: { select: { id: true, slug: true } } } } } },
      payments: { orderBy: { createdAt: "asc" } },
      shipments: { orderBy: { createdAt: "asc" } },
      customer: { select: { id: true, firstName: true, lastName: true, orderCount: true, lifetimeValue: true, tags: true } },
    },
  });
  if (!order) return null;
  const timeline = await db.auditLog.findMany({ where: { entity: "order", entityId: id }, orderBy: { createdAt: "asc" }, include: { actor: { select: { name: true, email: true } } } });
  return { order, timeline, shipped: shippedQuantities(order.items, order.shipments) };
}

/** Quantity already shipped per order item. A shipment without an item list covers the whole order. */
export function shippedQuantities(items: { id: string; quantity: number }[], shipments: { items: Prisma.JsonValue }[]) {
  const out = new Map<string, number>(items.map((i) => [i.id, 0]));
  for (const s of shipments) {
    const list = s.items as { orderItemId: string; quantity: number }[] | null;
    if (!list) items.forEach((i) => out.set(i.id, i.quantity));
    else for (const l of list) out.set(l.orderItemId, (out.get(l.orderItemId) ?? 0) + l.quantity);
  }
  return out;
}

const toAdminError = (err: unknown): never => {
  if (err instanceof OrderTransitionError) throw new AdminError("invalid_transition", err.message, 409);
  throw err;
};

/** Plain status moves from the order page. Shipping, QC sending and refunds have their own steps. */
export const STAFF_MOVES: readonly OrderStatus[] = ["qc_pending", "packed", "delivered", "cancelled"];

export const transitionSchema = z.object({ to: z.enum(["qc_pending", "packed", "delivered", "cancelled"]), reason: z.string().trim().max(500).optional() });

export async function staffTransition(orderId: string, input: z.infer<typeof transitionSchema>, actor: Actor) {
  const order = await db.order.findUniqueOrThrow({ where: { id: orderId } });
  // Packing waits for the client's approval of the QC photographs, unless staff record why not (e.g. approved by phone).
  if (input.to === "packed" && !order.qcApprovedAt && !input.reason) {
    throw new AdminError("qc_not_approved", "The client has not approved the QC photographs yet. Add a reason to pack anyway.", 422);
  }
  if (input.to === "cancelled" && !input.reason) throw new AdminError("reason_required", "Give a reason for the cancellation.", 422);
  await transitionOrder(orderId, input.to, { actorId: actor.id, ip: actor.ip, reason: input.reason }).catch(toAdminError);
  if (input.to === "cancelled") {
    await db.payment.updateMany({ where: { orderId, status: "created" }, data: { status: "failed", failureCode: "order_cancelled" } });
  }
}

export async function clearReview(orderId: string, note: string, actor: Actor) {
  await db.$transaction(async (tx) => {
    const o = await tx.order.findUniqueOrThrow({ where: { id: orderId } });
    if (!o.reviewRequired) throw new AdminError("not_flagged", "This order is not waiting for review.");
    await tx.order.update({ where: { id: orderId }, data: { reviewRequired: false } });
    await audit({ actorId: actor.id, action: "order.review_cleared", entity: "order", entityId: orderId, diff: { note, flags: o.riskFlags }, ip: actor.ip }, tx);
  });
}

export async function updateNotes(orderId: string, notes: string, actor: Actor) {
  await db.$transaction(async (tx) => {
    const before = await tx.order.findUniqueOrThrow({ where: { id: orderId }, select: { notes: true } });
    await tx.order.update({ where: { id: orderId }, data: { notes: notes || null } });
    await audit({ actorId: actor.id, action: "order.notes_updated", entity: "order", entityId: orderId, diff: { from: before.notes, to: notes || null }, ip: actor.ip }, tx);
  });
}

// ---------------------------------------------------------------- QC photographs

const QC_EDITABLE: readonly OrderStatus[] = ["paid", "qc_pending"];

/** Photographs of the exact piece, per order item. Uploading moves a paid order into QC. */
export async function addQcPhotos(orderId: string, orderItemId: string, files: File[], actor: Actor) {
  const order = await db.order.findUniqueOrThrow({ where: { id: orderId }, include: { items: true } });
  if (!QC_EDITABLE.includes(order.status)) throw new AdminError("qc_locked", `Photographs can be added while the order is in QC (now: ${order.status.replace(/_/g, " ")}).`);
  const item = order.items.find((i) => i.id === orderItemId);
  if (!item) throw new AdminError("not_found", "Order item not found.", 404);
  const urls: string[] = [];
  for (const f of files) {
    const img = await readImageUpload(f);
    const { url } = await putObject(`qc/${order.number}/${randomUUID()}.${EXT[img.type]}`, img.buf, img.type);
    urls.push(url);
  }
  await db.$transaction(async (tx) => {
    if (order.status === "paid") await transitionOrder(orderId, "qc_pending", { actorId: actor.id, ip: actor.ip, reason: "QC photographs started", tx });
    await tx.orderItem.update({ where: { id: item.id }, data: { qcPhotos: { push: urls } } });
    await tx.order.update({ where: { id: orderId }, data: { qcPhotoStatus: "shot" } });
    await audit({ actorId: actor.id, action: "order.qc_photos_added", entity: "order", entityId: orderId, diff: { sku: item.sku, photos: urls }, ip: actor.ip }, tx);
  });
  return urls.length;
}

export async function removeQcPhoto(orderId: string, orderItemId: string, url: string, actor: Actor) {
  await db.$transaction(async (tx) => {
    const order = await tx.order.findUniqueOrThrow({ where: { id: orderId } });
    if (!QC_EDITABLE.includes(order.status)) throw new AdminError("qc_locked", "Photographs already sent to the client cannot be removed.");
    const item = await tx.orderItem.findFirst({ where: { id: orderItemId, orderId } });
    if (!item || !item.qcPhotos.includes(url)) throw new AdminError("not_found", "Photograph not found.", 404);
    await tx.orderItem.update({ where: { id: item.id }, data: { qcPhotos: item.qcPhotos.filter((u) => u !== url) } });
    await audit({ actorId: actor.id, action: "order.qc_photo_removed", entity: "order", entityId: orderId, diff: { sku: item.sku, photo: url }, ip: actor.ip }, tx);
  });
}

const absolute = (u: string) => (/^https?:\/\//.test(u) ? u : `${BRAND.siteUrl}${u}`);

/** Sends the photographs to the client for approval: every item needs at least one. */
export async function sendQcPhotos(orderId: string, actor: Actor) {
  const order = await db.order.findUniqueOrThrow({ where: { id: orderId }, include: { items: true } });
  const missing = order.items.filter((i) => !i.qcPhotos.length);
  if (missing.length) throw new AdminError("qc_incomplete", `Add photographs for ${missing.map((i) => i.sku).join(", ")} first.`, 422);
  await db.$transaction(async (tx) => {
    await transitionOrder(orderId, "qc_sent", { actorId: actor.id, ip: actor.ip, reason: "QC photographs sent to client", tx });
    await tx.order.update({ where: { id: orderId }, data: { qcPhotoStatus: "sent" } });
  }).catch(toAdminError);
  const ship = order.shippingAddress as { firstName: string };
  await queueEmail({
    to: order.email,
    template: "qcPhotos",
    dedupeKey: `qc-photos:${orderId}`,
    data: { number: order.number, name: ship.firstName, url: `${orderUrl(order.number)}#qc`, items: order.items.map((i) => ({ title: i.title, variant: i.variantName, photos: i.qcPhotos.map(absolute) })) },
  });
}

/** The client approves the photographs from the order page (signed link, no staff actor). */
export async function approveQcPhotos(number: string, ip: string | null) {
  const order = await db.order.findUnique({ where: { number } });
  if (!order) throw new AdminError("not_found", "Order not found.", 404);
  if (order.qcApprovedAt) return { alreadyApproved: true };
  if (order.status !== "qc_sent") throw new AdminError("not_ready", "There are no photographs waiting for approval.");
  await db.$transaction(async (tx) => {
    const n = await tx.order.updateMany({ where: { id: order.id, qcApprovedAt: null }, data: { qcApprovedAt: new Date(), qcPhotoStatus: "approved" } });
    if (n.count) await audit({ actorId: null, action: "order.qc_approved", entity: "order", entityId: order.id, diff: { by: "client" }, ip }, tx);
  });
  return { alreadyApproved: false };
}

// ---------------------------------------------------------------- shipping (split shipments)

export const shipSchema = z.object({
  carrier: z.string().trim().min(2).max(40),
  tracking: z.string().trim().min(4).max(64).regex(/^[A-Za-z0-9 -]+$/, "Letters, numbers, spaces and hyphens only"),
  /** Omit to ship everything not yet shipped. */
  items: z.array(z.object({ orderItemId: z.uuid(), quantity: z.number().int().min(1).max(100) })).max(100).optional(),
});

/**
 * Ships some or all of a packed order. The order stays "packed" with fulfilment "partial" until the last
 * piece leaves, then moves to "shipped". The client gets one email per shipment.
 */
export async function shipOrder(orderId: string, input: z.infer<typeof shipSchema>, actor: Actor) {
  const { order, shipment, complete } = await db.$transaction(async (tx) => {
    const order = await tx.order.findUniqueOrThrow({ where: { id: orderId }, include: { items: true, shipments: true } });
    if (order.status !== "packed") throw new AdminError("not_packed", "Only packed orders can be shipped.");
    const shipped = shippedQuantities(order.items, order.shipments);
    const remaining = order.items.map((i) => ({ orderItemId: i.id, quantity: i.quantity - (shipped.get(i.id) ?? 0) })).filter((r) => r.quantity > 0);
    const lines = input.items?.filter((l) => l.quantity > 0) ?? remaining;
    if (!lines.length) throw new AdminError("nothing_to_ship", "Choose at least one piece to ship.", 422);
    for (const l of lines) {
      const left = remaining.find((r) => r.orderItemId === l.orderItemId)?.quantity ?? 0;
      if (l.quantity > left) throw new AdminError("too_many", "That is more than is left to ship for one of the pieces.", 422);
    }
    const complete = remaining.every((r) => (lines.find((l) => l.orderItemId === r.orderItemId)?.quantity ?? 0) === r.quantity);
    const shipment = await tx.shipment.create({ data: { orderId, carrier: input.carrier, tracking: input.tracking, status: "in_transit", shippedAt: new Date(), items: lines } });
    await tx.order.update({ where: { id: orderId }, data: { fulfillmentStatus: complete ? "fulfilled" : "partial", carrier: input.carrier, trackingNumber: input.tracking } });
    await audit({ actorId: actor.id, action: "order.shipment_created", entity: "order", entityId: orderId, diff: { carrier: input.carrier, tracking: input.tracking, items: lines, complete }, ip: actor.ip }, tx);
    if (complete) await transitionOrder(orderId, "shipped", { actorId: actor.id, ip: actor.ip, carrier: input.carrier, tracking: input.tracking, skipShipment: true, tx });
    return { order, shipment, complete };
  }).catch(toAdminError);
  const ship = order.shippingAddress as { firstName: string };
  await queueEmail({ to: order.email, template: "orderShipped", dedupeKey: `order-shipped:${shipment.id}`, data: { number: order.number, carrier: input.carrier, tracking: input.tracking, url: orderUrl(order.number), name: ship.firstName } });
  return { complete };
}

// ---------------------------------------------------------------- refunds

export const refundSchema = z.object({
  paymentId: z.uuid(),
  amount: money,
  reason,
  /** For a PSP without a refund API (Infini): staff confirm they refunded it in the PSP's dashboard. */
  manualConfirmed: z.boolean().default(false),
  restock: z.boolean().default(false),
});

/**
 * Refunds part or all of a captured payment through its PSP. The amount is reserved on the payment row
 * first, so two staff members (or a double click) cannot refund the same money twice; if the PSP refuses,
 * the reservation is released. A full refund moves the order to "refunded".
 */
export async function refundPayment(orderId: string, input: z.infer<typeof refundSchema>, actor: Actor) {
  const payment = await db.payment.findFirst({ where: { id: input.paymentId, orderId }, include: { order: { include: { items: true } } } });
  if (!payment) throw new AdminError("not_found", "Payment not found.", 404);
  if (payment.status !== "captured" && payment.status !== "refunded") throw new AdminError("not_captured", "Only captured payments can be refunded.");
  const before = toMinor(payment.refundedAmount.toString());
  const amount = toMinor(input.amount);
  const captured = toMinor(payment.amount.toString());
  if (amount <= 0n) throw new AdminError("invalid_amount", "Enter an amount above zero.", 422);
  if (before + amount > captured) throw new AdminError("too_much", `At most ${fromMinor(captured - before)} ${payment.currency} can still be refunded.`, 422);
  const provider = getProvider(payment.provider);
  if (!provider?.refund && !input.manualConfirmed) {
    throw new AdminError("manual_refund", `${payment.provider} refunds are made in its own dashboard. Refund it there, then confirm here to record it.`, 422);
  }

  const after = fromMinor(before + amount);
  const reserved = await db.payment.updateMany({ where: { id: payment.id, refundedAmount: payment.refundedAmount }, data: { refundedAmount: new Prisma.Decimal(after) } });
  if (reserved.count !== 1) throw new AdminError("conflict", "Another refund on this payment was just made. Reload and check before trying again.");

  let refundRef = "manual";
  if (provider?.refund) {
    try {
      if (!payment.providerRef) throw new Error("This payment has no PSP reference.");
      ({ refundRef } = await provider.refund({ providerRef: payment.providerRef, amountMinor: amount, currency: payment.currency, key: `refund-${payment.id}-${before}-${amount}` }));
    } catch (err) {
      await db.payment.updateMany({ where: { id: payment.id, refundedAmount: new Prisma.Decimal(after) }, data: { refundedAmount: payment.refundedAmount } });
      logger.warn("refund.failed", { payment: payment.id, err: String(err) });
      if (err instanceof PaymentRejectedError) throw new AdminError("psp_rejected", `${payment.provider} refused the refund: ${err.message}`, 422);
      if (err instanceof TechnicalPaymentError) throw new AdminError("psp_unavailable", `${payment.provider} could not be reached. Nothing was refunded; try again shortly.`, 502);
      throw new AdminError("refund_failed", err instanceof Error ? err.message : "Refund failed.", 422);
    }
  }

  const full = before + amount === captured;
  await db.$transaction(async (tx: Tx) => {
    if (full) await tx.payment.update({ where: { id: payment.id }, data: { status: "refunded" } });
    const order = payment.order;
    if (order.customerId) await tx.customer.update({ where: { id: order.customerId }, data: { lifetimeValue: { decrement: new Prisma.Decimal(fromMinor(amount)) } } });
    if (input.restock) {
      for (const i of order.items.filter((x) => x.variantId)) {
        await tx.variant.update({ where: { id: i.variantId! }, data: { stock: { increment: i.quantity } } });
        await tx.inventoryMovement.create({ data: { variantId: i.variantId!, delta: i.quantity, reason: "refund_restock", orderId } });
      }
    }
    await audit({ actorId: actor.id, action: "order.refund", entity: "order", entityId: orderId, diff: { payment: payment.id, provider: payment.provider, amount: fromMinor(amount), currency: payment.currency, refundRef, reason: input.reason, manual: !provider?.refund, restocked: input.restock, full }, ip: actor.ip }, tx);
    if (full && canTransition(order.status, "refunded")) await transitionOrder(orderId, "refunded", { actorId: actor.id, ip: actor.ip, reason: input.reason, tx });
  });
  return { refundRef, full };
}

// ---------------------------------------------------------------- price change before payment

export const priceSchema = z.object({ discountTotal: money, shippingTotal: money, reason });

/**
 * Changes discount and shipping on an unpaid order; the grand total follows (the database CHECK holds the
 * sum). Open payment sessions are closed, so the client pays the new amount from the order page, and a
 * late payment at the old amount is held for review instead of confirming the order.
 */
export async function adjustPrice(orderId: string, input: z.infer<typeof priceSchema>, actor: Actor) {
  await db.$transaction(async (tx) => {
    const o = await tx.order.findUniqueOrThrow({ where: { id: orderId } });
    if (!["pending", "awaiting_payment"].includes(o.status)) throw new AdminError("already_paid", "Prices can only change before payment. Use a refund instead.");
    const sub = toMinor(o.subtotal.toString()), tax = toMinor(o.taxTotal.toString());
    const discount = toMinor(input.discountTotal), shipping = toMinor(input.shippingTotal);
    const grand = sub - discount + shipping + tax;
    if (grand < 100n) throw new AdminError("invalid_amount", "The new total must be at least 1.00.", 422);
    await tx.order.update({ where: { id: orderId }, data: { discountTotal: new Prisma.Decimal(fromMinor(discount)), shippingTotal: new Prisma.Decimal(fromMinor(shipping)), grandTotal: new Prisma.Decimal(fromMinor(grand)) } });
    await tx.payment.updateMany({ where: { orderId, status: "created" }, data: { status: "failed", failureCode: "price_changed" } });
    await audit({ actorId: actor.id, action: "order.price_changed", entity: "order", entityId: orderId, diff: { discountTotal: { from: o.discountTotal.toString(), to: fromMinor(discount) }, shippingTotal: { from: o.shippingTotal.toString(), to: fromMinor(shipping) }, grandTotal: { from: o.grandTotal.toString(), to: fromMinor(grand) }, reason: input.reason }, ip: actor.ip }, tx);
  });
}

export function refundable(p: { status: string; amount: Prisma.Decimal; refundedAmount: Prisma.Decimal }) {
  return p.status === "captured" ? fromMinor(toMinor(p.amount.toString()) - toMinor(p.refundedAmount.toString())) : "0.00";
}

export { PAID_STATUSES };
