import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { BRAND, formatOrderNumber } from "@/lib/brand";
import { fromMinor, toMinor } from "@/lib/currency";
import { logger } from "@/lib/logger";
import { getRates } from "../catalog/service";
import { PROVIDERS, createPaymentSession, currentPaymentSettings, providersFor } from "../payments/router";
import { PaymentMethodUnavailableError, PaymentRejectedError, TechnicalPaymentError } from "../payments/types";
import type { ProviderId } from "./regions";
import { buildQuote, type QuoteLineInput } from "./quote";
import { requiresThreeDS } from "./regions";
import { RISK_REVIEW_THRESHOLD, scoreRisk } from "./risk";
import type { CheckoutInput } from "./schema";
import { signOrderAccess } from "../orders/access";

export class CheckoutError extends Error {
  constructor(public code: "empty_bag" | "out_of_stock" | "payment_unavailable" | "payment_rejected" | "method_unavailable" | "not_found", message: string, public status = 409) {
    super(message);
  }
}

/** Stock is held for this long while the client pays; unpaid orders are then cancelled and stock released. */
export const RESERVATION_MINUTES = 45;

async function loadCart(token: string | undefined) {
  if (!token) return null;
  return db.cart.findUnique({
    where: { token },
    include: { items: { orderBy: { createdAt: "asc" }, include: { variant: { include: { product: { select: { title: true, status: true } } } } } } },
  });
}

async function activeDiscount(code: string | null) {
  if (!code) return null;
  const d = await db.discount.findUnique({ where: { code } });
  const now = new Date();
  if (!d || !d.active || (d.startsAt && d.startsAt > now) || (d.endsAt && d.endsAt < now) || (d.maxUses !== null && d.usedCount >= d.maxUses)) return null;
  return d;
}

const variantName = (v: { color: string | null; size: string | null }) => [v.color, v.size && `Size ${v.size}`].filter(Boolean).join(" · ") || null;

export async function quoteCart(token: string | undefined, country: string, currency: string) {
  const cart = await loadCart(token);
  const items = cart?.items.filter((i) => i.variant.product.status === "active") ?? [];
  if (!cart || !items.length) throw new CheckoutError("empty_bag", "Your bag is empty.", 422);
  const lines: QuoteLineInput[] = items.map((i) => ({ variantId: i.variantId, title: i.variant.product.title, variantName: variantName(i.variant), sku: i.variant.sku, quantity: i.quantity, usdUnitMinor: toMinor(i.variant.price.toString()) }));
  const discount = await activeDiscount(cart.discountCode);
  const rule = discount && { type: discount.type, value: discount.value.toString(), minSubtotal: discount.minSubtotal?.toString() ?? null };
  return { cart, discount, quote: buildQuote(lines, currency, await getRates(), country, rule, toMinor) };
}

async function nextOrderNumber(tx: Prisma.TransactionClient, now: Date) {
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const count = await tx.order.count({ where: { createdAt: { gte: start } } });
  return formatOrderNumber(now, count + 1);
}

interface Meta { ip?: string; userAgent?: string | null; customerId?: string | null; source?: string | null }

/** Creates the order (stock reserved, prices locked) and a hosted payment session. Idempotent per key. */
export async function placeOrder(cartToken: string | undefined, input: CheckoutInput, idempotencyKey: string, meta: Meta) {
  const existing = await db.order.findUnique({ where: { idempotencyKey }, include: { payments: true } });
  if (existing) return startPayment(existing.id, input.locale, input.paymentProvider);

  const { cart, discount, quote } = await quoteCart(cartToken, input.shipping.country, input.currency);
  const billing = input.billingSameAsShipping ? input.shipping : input.billing!;
  // Check the chosen payment option before holding any stock.
  if (input.paymentProvider && !providersFor(billing.country, input.currency, PROVIDERS, (await currentPaymentSettings()).settings).some((p) => p.id === input.paymentProvider)) {
    throw new CheckoutError("method_unavailable", "This payment method isn't available for your billing country or currency. Please choose another.", 422);
  }
  const now = new Date();

  const [priorPaid, recentFailures, owner] = await Promise.all([
    db.order.count({ where: { email: input.email, status: { in: ["paid", "qc_pending", "qc_sent", "packed", "shipped", "delivered"] } } }),
    db.payment.count({ where: { status: "failed", createdAt: { gte: new Date(Date.now() - 86_400_000) }, order: { email: input.email } } }),
    db.customer.findUnique({ where: { email: input.email } }),
  ]);
  const risk = scoreRisk({ email: input.email, shippingCountry: input.shipping.country, billingCountry: billing.country, usdTotalMinor: quote.usdTotalMinor, isReturningCustomer: priorPaid > 0, recentFailedPayments: recentFailures });

  // Link to the signed-in client; a guest's order is linked only when no account owns the email (claimed later via a magic link).
  const customerId = meta.customerId ?? (owner ? (owner.passwordHash || owner.emailVerifiedAt ? null : owner.id) : (await db.customer.create({ data: { email: input.email, firstName: input.shipping.firstName, lastName: input.shipping.lastName, locale: input.locale, currency: input.currency, source: meta.source ?? null } })).id);

  let order;
  for (let attempt = 0; ; attempt++) {
    try {
      order = await db.$transaction(async (tx) => {
        for (const l of quote.lines) {
          const held = await tx.variant.updateMany({ where: { id: l.variantId, stock: { gte: l.quantity } }, data: { stock: { decrement: l.quantity } } });
          if (held.count !== 1) throw new CheckoutError("out_of_stock", `${l.title} has just sold out in this size or colour. Please review your bag.`);
        }
        const number = await nextOrderNumber(tx, now);
        const o = await tx.order.create({
          data: {
            number,
            customerId,
            email: input.email,
            status: "awaiting_payment",
            currency: quote.currency,
            subtotal: fromMinor(quote.subtotalMinor),
            discountTotal: fromMinor(quote.discountMinor),
            shippingTotal: fromMinor(quote.shippingMinor),
            taxTotal: fromMinor(quote.taxMinor),
            grandTotal: fromMinor(quote.totalMinor),
            shippingAddress: input.shipping,
            billingAddress: billing,
            shippingMethod: "express_complimentary",
            giftWrap: cart.giftWrap,
            giftMessage: cart.giftMessage,
            riskScore: risk.score,
            riskFlags: risk.flags,
            reviewRequired: risk.score >= RISK_REVIEW_THRESHOLD,
            ipAddress: meta.ip,
            userAgent: meta.userAgent ?? undefined,
            idempotencyKey,
            reservedUntil: new Date(now.getTime() + RESERVATION_MINUTES * 60_000),
            items: { create: quote.lines.map((l) => ({ variantId: l.variantId, sku: l.sku, title: l.title, variantName: l.variantName, quantity: l.quantity, unitPrice: fromMinor(l.unitMinor), lineTotal: fromMinor(l.lineMinor) })) },
          },
        });
        await tx.inventoryMovement.createMany({ data: quote.lines.map((l) => ({ variantId: l.variantId, delta: -l.quantity, reason: "order_reserved", orderId: o.id })) });
        if (discount && quote.discountMinor > 0n) {
          await tx.discountRedemption.create({ data: { discountId: discount.id, orderId: o.id, amount: fromMinor(quote.discountMinor) } });
          await tx.discount.update({ where: { id: discount.id }, data: { usedCount: { increment: 1 } } });
        }
        if (input.acceptsMarketing) await tx.consent.create({ data: { customerId, email: input.email, type: "newsletter.pending", granted: false, ip: meta.ip } });
        await tx.auditLog.create({ data: { action: "order.created", entity: "order", entityId: o.id, diff: { number, total: o.grandTotal.toString(), currency: o.currency, risk: risk.score }, ip: meta.ip } });
        return o;
      });
      break;
    } catch (err) {
      // Two orders raced for the same monthly number: retry with the next one.
      const dupNumber = err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002" && String(err.meta?.target).includes("number");
      if (!dupNumber || attempt >= 4) throw err;
    }
  }

  if (meta.customerId) {
    const hasAddress = await db.address.count({ where: { customerId: meta.customerId } });
    if (!hasAddress) {
      const { company, line2, region, phone, ...a } = input.shipping;
      await db.address.create({ data: { ...a, company: company || null, line2: line2 || null, region: region || null, phone: phone || null, customerId: meta.customerId, isDefault: true } });
    }
  }
  return startPayment(order.id, input.locale, input.paymentProvider);
}

/** Billing country of an order (falls back to the delivery country). */
export function orderCountry(order: { billingAddress: unknown; shippingAddress: unknown }): string {
  return (order.billingAddress as { country: string } | null)?.country ?? (order.shippingAddress as { country: string }).country;
}

/**
 * Opens a payment session for an unpaid order (first attempt, or a retry after a failure).
 * `provider` is the client's choice at checkout; without one the region's first provider is used.
 */
export async function startPayment(orderId: string, locale: string, provider?: ProviderId) {
  const order = await db.order.findUniqueOrThrow({ where: { id: orderId }, include: { items: true, payments: true } });
  const access = signOrderAccess(order.number);
  const orderUrl = `${BRAND.siteUrl}/${locale}/checkout/success?order=${order.number}&key=${access}`;
  if (order.status !== "awaiting_payment") return { orderNumber: order.number, redirectUrl: orderUrl };
  const country = orderCountry(order);
  const rate = order.currency === "USD" ? "1" : ((await getRates())[order.currency as "EUR"] ?? "1");
  const usdApprox = (toMinor(order.grandTotal.toString()) * 10_000n) / toMinor(rate) / 100n; // total ÷ rate
  try {
    const session = await createPaymentSession(
      {
        orderId: order.id,
        country,
        orderNumber: order.number,
        email: order.email,
        currency: order.currency,
        amountMinor: toMinor(order.grandTotal.toString()),
        description: order.items.map((i) => `${i.title}${i.variantName ? ` (${i.variantName})` : ""} × ${i.quantity}`).join(", "),
        threeDS: requiresThreeDS(country, usdApprox),
        locale,
        successUrl: orderUrl,
        cancelUrl: `${BRAND.siteUrl}/${locale}/checkout?order=${order.number}&key=${access}&cancelled=1`,
        attempt: order.payments.length + 1,
        expiresAt: order.reservedUntil ?? undefined,
      },
      { provider },
    );
    await db.$transaction([
      db.payment.create({ data: { orderId: order.id, provider: session.provider, providerRef: session.providerRef, amount: order.grandTotal, currency: order.currency, status: "created" } }),
      db.order.update({ where: { id: order.id }, data: { paymentProvider: session.provider } }),
    ]);
    return { orderNumber: order.number, redirectUrl: session.redirectUrl };
  } catch (err) {
    logger.warn("payment.session_failed", { order: order.number, err: String(err) });
    if (err instanceof PaymentMethodUnavailableError) throw new CheckoutError("method_unavailable", "This payment method isn't available for your billing country or currency. Please choose another.", 422);
    if (err instanceof PaymentRejectedError) throw new CheckoutError("payment_rejected", "Payment could not be started. Please try another method or contact Client Care.", 402);
    if (err instanceof TechnicalPaymentError) throw new CheckoutError("payment_unavailable", "Payment is briefly unavailable. Your pieces are held for 45 minutes; please try again in a moment.", 503);
    throw err;
  }
}
