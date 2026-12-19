import type { OrderStatus, Prisma } from "@prisma/client";
import { Prisma as P } from "@prisma/client";
import { db } from "@/lib/db";
import { BRAND } from "@/lib/brand";
import { fromMinor, toMinor } from "@/lib/currency";
import { logger } from "@/lib/logger";
import { queueEmail } from "../email/service";
import type { WebhookResult } from "../payments/types";
import { getProvider } from "../payments/router";
import { rateLimit } from "@/lib/security/rate-limit";
import { signOrderAccess } from "./access";
import { canTransition } from "./state";
import { emitTrigger } from "../crm/automations";

export class OrderTransitionError extends Error {
  status = 409;
  constructor(public from: OrderStatus, public to: OrderStatus) {
    super(`Order cannot move from ${from} to ${to}.`);
  }
}

type Tx = Prisma.TransactionClient;

const dec = (d: { toString(): string }) => fromMinor(toMinor(d.toString()));

export const orderUrl = (number: string, locale = "en") => `${BRAND.siteUrl}/${locale}/checkout/success?order=${number}&key=${signOrderAccess(number)}`;

async function releaseStock(tx: Tx, orderId: string, reason: string) {
  const items = await tx.orderItem.findMany({ where: { orderId, variantId: { not: null } } });
  for (const i of items) await tx.variant.update({ where: { id: i.variantId! }, data: { stock: { increment: i.quantity } } });
  await tx.inventoryMovement.createMany({ data: items.map((i) => ({ variantId: i.variantId!, delta: i.quantity, reason, orderId })) });
}

/**
 * Moves an order along the state machine (DESIGN.md §7.2). Illegal moves throw OrderTransitionError (HTTP 409).
 * Every move is audit-logged; side effects (stock, emails) live here so every caller gets them.
 */
export async function transitionOrder(
  orderId: string,
  to: OrderStatus,
  opts: { actorId?: string | null; reason?: string; carrier?: string; tracking?: string; ip?: string | null; tx?: Tx; skipShipment?: boolean } = {},
) {
  const run = async (tx: Tx) => {
    const order = await tx.order.findUniqueOrThrow({ where: { id: orderId } });
    if (!canTransition(order.status, to)) throw new OrderTransitionError(order.status, to);
    // Optimistic guard: only one concurrent caller wins the move.
    const moved = await tx.order.updateMany({
      where: { id: orderId, status: order.status },
      data: {
        status: to,
        ...(to === "paid" && { paymentStatus: "captured", reservedUntil: null }),
        ...(to === "shipped" && { carrier: opts.carrier, trackingNumber: opts.tracking }),
        ...(to === "delivered" && { fulfillmentStatus: "fulfilled", deliveredAt: new Date() }),
        ...(to === "refunded" && { paymentStatus: "refunded" }),
      },
    });
    if (moved.count !== 1) throw new OrderTransitionError(order.status, to);
    if (to === "cancelled") await releaseStock(tx, orderId, "order_cancelled");
    if (to === "shipped" && !opts.skipShipment) {
      if (!opts.carrier || !opts.tracking) throw new Error("Carrier and tracking number are required to ship.");
      await tx.shipment.create({ data: { orderId, carrier: opts.carrier, tracking: opts.tracking, status: "in_transit", shippedAt: new Date() } });
    }
    if (to === "delivered") await tx.shipment.updateMany({ where: { orderId, deliveredAt: null }, data: { status: "delivered", deliveredAt: new Date() } });
    if (to === "paid" && order.customerId) {
      await tx.customer.update({ where: { id: order.customerId }, data: { orderCount: { increment: 1 }, lifetimeValue: { increment: order.grandTotal } } });
    }
    await tx.auditLog.create({ data: { action: `order.${to}`, entity: "order", entityId: orderId, actorId: opts.actorId ?? null, ip: opts.ip ?? null, diff: { from: order.status, to, reason: opts.reason } } });
    return { ...order, status: to };
  };
  // Inside a caller's transaction when one is passed, so its other writes commit or roll back with the move.
  const result = opts.tx ? await run(opts.tx) : await db.$transaction(run);

  const ship = result.shippingAddress as { firstName: string };
  if (to === "delivered" && !opts.tx) {
    await emitTrigger("order.delivered", { subjectKey: `order:${orderId}`, email: result.email, customerId: result.customerId, context: { order: result.number } });
  }
  if (to === "shipped" && !opts.skipShipment) {
    await queueEmail({ to: result.email, template: "orderShipped", dedupeKey: `order-shipped:${orderId}`, data: { number: result.number, carrier: opts.carrier!, tracking: opts.tracking!, url: orderUrl(result.number), name: ship.firstName } });
  }
  return result;
}

async function sendConfirmation(orderId: string) {
  const o = await db.order.findUniqueOrThrow({ where: { id: orderId }, include: { items: true } });
  const ship = o.shippingAddress as { firstName: string };
  await queueEmail({
    to: o.email,
    template: "orderConfirmation",
    dedupeKey: `order-confirmation:${o.id}`,
    data: {
      number: o.number,
      currency: o.currency,
      items: o.items.map((i) => ({ title: i.title, variant: i.variantName, quantity: i.quantity, lineTotal: dec(i.lineTotal) })),
      subtotal: dec(o.subtotal),
      discountTotal: dec(o.discountTotal),
      taxTotal: dec(o.taxTotal),
      grandTotal: dec(o.grandTotal),
      shippingName: ship.firstName,
      url: orderUrl(o.number),
    },
  });
}

/**
 * Applies a verified PSP event. Idempotent: each (provider, eventId) is processed once, and a payment
 * is captured once. Amount or currency mismatches never mark an order paid; they flag it for review.
 */
export async function applyPaymentEvent(provider: string, ev: WebhookResult) {
  try {
    await db.webhookEvent.create({ data: { provider, eventId: ev.eventId, type: ev.type } });
  } catch (err) {
    if (err instanceof P.PrismaClientKnownRequestError && err.code === "P2002") return { duplicate: true };
    throw err;
  }
  if (ev.outcome === "ignored" || !ev.providerRef) return { ignored: true };

  const payment = await db.payment.findUnique({ where: { providerRef: ev.providerRef }, include: { order: true } });
  if (!payment || (ev.orderId && payment.orderId !== ev.orderId)) {
    logger.error("payment.unknown_reference", { provider, ref: ev.providerRef });
    return { ignored: true };
  }
  const order = payment.order;

  if (ev.outcome === "paid") {
    if (payment.status === "captured") return { duplicate: true };
    // The session's amount must still be the order's total: staff may have changed the price since.
    const amountOk = (ev.amountMinor === undefined || ev.amountMinor === toMinor(payment.amount.toString())) && toMinor(payment.amount.toString()) === toMinor(order.grandTotal.toString());
    const currencyOk = !ev.currency || ev.currency === payment.currency;
    await db.payment.update({ where: { id: payment.id }, data: { status: "captured" } });
    if (!amountOk || !currencyOk || order.status !== "awaiting_payment") {
      // Paid amount differs, or the order was already cancelled (e.g. reservation expired): hold for a person.
      await db.order.update({ where: { id: order.id }, data: { reviewRequired: true, riskFlags: { push: !amountOk || !currencyOk ? "payment_mismatch" : `paid_while_${order.status}` } } });
      logger.error("payment.needs_review", { order: order.number, amountOk, currencyOk, status: order.status, paid: ev.amountMinor !== undefined ? fromMinor(ev.amountMinor) : null });
      return { review: true };
    }
    await transitionOrder(order.id, "paid", { reason: `${provider}:${ev.eventId}` });
    await transitionOrder(order.id, "qc_pending", { reason: "awaiting atelier inspection" });
    await sendConfirmation(order.id);
    return { paid: true };
  }

  if (ev.outcome === "failed" || ev.outcome === "expired") {
    if (payment.status === "created") await db.payment.update({ where: { id: payment.id }, data: { status: "failed", failureCode: ev.failureCode ?? ev.outcome } });
    return { failed: true };
  }
  return { ignored: true };
}

/**
 * When the client comes back from a hosted payment page, ask the PSP for the payment's state instead of
 * waiting for its webhook (late webhooks, or none reachable in a sandbox). Goes through the same
 * idempotent path as webhooks, so a later webhook for the same payment changes nothing.
 * Never throws: on any PSP problem the page keeps showing "confirming" and the webhook settles it.
 */
export async function reconcilePayment(orderNumber: string) {
  const payment = await db.payment.findFirst({ where: { order: { number: orderNumber, status: "awaiting_payment" } }, orderBy: { createdAt: "desc" } });
  if (!payment?.providerRef || payment.status !== "created") return;
  const provider = getProvider(payment.provider);
  if (!provider?.syncStatus || !provider.configured()) return;
  if (!(await rateLimit(`psp-sync:${payment.providerRef}`, 1, 4))) return;
  try {
    const ev = await provider.syncStatus(payment.providerRef);
    if (ev.outcome !== "ignored") await applyPaymentEvent(provider.id, ev);
  } catch (err) {
    logger.warn("payment.sync_failed", { order: orderNumber, provider: provider.id, err: String(err) });
  }
}

/** Cancels unpaid orders whose reservation has lapsed and returns their stock (runs every few minutes). */
export async function expireUnpaidOrders(now = new Date()) {
  const due = await db.order.findMany({ where: { status: "awaiting_payment", reservedUntil: { lt: now } }, select: { id: true } });
  let cancelled = 0;
  for (const o of due) {
    try {
      await transitionOrder(o.id, "cancelled", { reason: "reservation_expired" });
      cancelled++;
    } catch (err) {
      if (!(err instanceof OrderTransitionError)) throw err; // paid in the meantime
    }
  }
  return cancelled;
}

export async function findOrderByNumber(number: string) {
  return db.order.findUnique({ where: { number }, include: { items: true, shipments: { orderBy: { createdAt: "asc" } }, payments: { orderBy: { createdAt: "desc" }, take: 1 } } });
}
