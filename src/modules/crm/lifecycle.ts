import { db } from "@/lib/db";
import { BRAND } from "@/lib/brand";
import { logger } from "@/lib/logger";
import { unsubscribeToken } from "@/lib/security/sign";
import { queueEmail } from "../email/service";
import { orderUrl } from "../orders/service";
import { emitTrigger } from "./automations";

/**
 * Lifecycle emails (DESIGN.md §7.4). Each is sent once per subject (dedupe keys in email_logs) and only
 * where the client has agreed to hear from us: bag reminders need marketing consent; review requests and
 * aftercare follow a purchase and are service messages.
 */
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const site = () => BRAND.siteUrl.replace(/\/$/, "");

const sentAlready = async (key: string) => Boolean(await db.emailLog.findUnique({ where: { dedupeKey: key }, select: { id: true } }));

/**
 * abandoned-bag (every 15 minutes): bags of signed-in clients, untouched for 4 hours (first email) and
 * 48 hours (second). "For you" in tone, never a discount. Stops as soon as the client orders, empties the
 * bag, changes it (the reminder sequence restarts from the change) or withdraws consent.
 */
export async function abandonedBags(now = new Date()) {
  const carts = await db.cart.findMany({
    where: { customerId: { not: null }, updatedAt: { lte: new Date(now.getTime() - 4 * HOUR), gte: new Date(now.getTime() - 72 * HOUR) }, items: { some: {} } },
    include: { customer: { select: { id: true, email: true, firstName: true, locale: true, acceptsMarketing: true, deletedAt: true } }, items: { include: { variant: { include: { product: { select: { title: true } } } } } } },
  });
  let sent = 0;
  for (const c of carts) {
    const cust = c.customer;
    if (!cust || cust.deletedAt) continue;
    const ordered = await db.order.count({ where: { OR: [{ customerId: cust.id }, { email: cust.email }], createdAt: { gte: c.updatedAt } } });
    if (ordered) continue;
    const stage = now.getTime() - c.updatedAt.getTime() >= 48 * HOUR ? 2 : 1;
    const key = `abandoned-bag:${c.id}:${c.updatedAt.getTime()}:${stage}`;
    if (await sentAlready(key)) continue;
    // Automations hear about every abandoned bag; the built-in reminder goes only to clients who opted in.
    if (stage === 1) await emitTrigger("cart.abandoned", { subjectKey: `cart:${c.id}:${c.updatedAt.getTime()}`, email: cust.email, customerId: cust.id, context: { items: c.items.length } });
    if (!cust.acceptsMarketing) continue;
    // The second email only follows a first one for the same version of the bag.
    if (stage === 2 && !(await sentAlready(`abandoned-bag:${c.id}:${c.updatedAt.getTime()}:1`))) continue;
    await queueEmail({
      to: cust.email, template: "abandonedBag", dedupeKey: key,
      data: { name: cust.firstName, second: stage === 2, items: c.items.map((i) => ({ title: i.variant.product.title, variant: [i.variant.color, i.variant.size].filter(Boolean).join(" · ") || null })), url: `${site()}/${cust.locale}/cart`, unsubscribeUrl: `${site()}/${cust.locale}/unsubscribe?t=${unsubscribeToken(cust.email)}` },
    });
    sent++;
  }
  if (sent) logger.info("crm.abandoned_bag_sent", { sent });
  return sent;
}

/** review-request (daily): 14 days after delivery, once per order. */
export async function reviewRequests(now = new Date()) {
  const orders = await db.order.findMany({
    where: { status: "delivered", deliveredAt: { lte: new Date(now.getTime() - 14 * DAY), gte: new Date(now.getTime() - 21 * DAY) } },
    select: { id: true, number: true, email: true, shippingAddress: true, customer: { select: { locale: true, deletedAt: true } }, items: { select: { title: true } } },
  });
  let sent = 0;
  for (const o of orders) {
    if (o.customer?.deletedAt) continue;
    const key = `review-request:${o.id}`;
    if (await sentAlready(key)) continue;
    await queueEmail({ to: o.email, template: "reviewRequest", dedupeKey: key, data: { name: (o.shippingAddress as { firstName?: string }).firstName ?? null, number: o.number, items: o.items.map((i) => i.title), url: `${orderUrl(o.number, o.customer?.locale ?? "en")}#review` } });
    sent++;
  }
  return sent;
}

/** aftercare-reminder (daily): six months after delivery, once per order. */
export async function aftercareReminders(now = new Date()) {
  const orders = await db.order.findMany({
    where: { status: "delivered", deliveredAt: { lte: new Date(now.getTime() - 182 * DAY), gte: new Date(now.getTime() - 189 * DAY) } },
    select: { id: true, email: true, shippingAddress: true, customer: { select: { locale: true, deletedAt: true } }, items: { select: { title: true } } },
  });
  let sent = 0;
  for (const o of orders) {
    if (o.customer?.deletedAt) continue;
    const key = `aftercare:${o.id}`;
    if (await sentAlready(key)) continue;
    await queueEmail({ to: o.email, template: "aftercareReminder", dedupeKey: key, data: { name: (o.shippingAddress as { firstName?: string }).firstName ?? null, items: o.items.map((i) => i.title), url: `${site()}/${o.customer?.locale ?? "en"}/client-care#aftercare` } });
    sent++;
  }
  return sent;
}
