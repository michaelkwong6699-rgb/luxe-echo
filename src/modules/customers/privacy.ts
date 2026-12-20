import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";

/**
 * GDPR/CCPA requests (DESIGN.md §10): export everything we hold about a client, and erase it.
 * Orders, payments and invoices are kept on erasure because tax law requires them (ten years);
 * everything else that identifies the client is deleted or anonymised.
 */

const iso = (d: Date | null | undefined) => (d ? d.toISOString() : null);
const str = (v: unknown) => (v == null ? null : String(v));

/** Placeholder address used after erasure; it can never receive mail. */
export const erasedEmail = (customerId: string) => `deleted+${customerId}@invalid.luxeecho`;

export async function exportCustomerData(customerId: string) {
  const c = await db.customer.findUniqueOrThrow({
    where: { id: customerId },
    include: {
      addresses: true,
      consents: { orderBy: { createdAt: "asc" } },
      wishlistItems: { include: { product: { select: { slug: true, title: true } } } },
      orders: { orderBy: { createdAt: "asc" }, include: { items: true, shipments: true, payments: { select: { provider: true, status: true, amount: true, currency: true, createdAt: true } } } },
      reviews: true,
      appointments: { orderBy: { startsAt: "asc" } },
      tickets: { orderBy: { createdAt: "asc" }, include: { messages: { where: { authorType: { not: "note" } }, orderBy: { createdAt: "asc" } } } },
    },
  });
  const [byEmailConsents, recipients, guestTickets, guestAppointments] = await Promise.all([
    db.consent.findMany({ where: { email: c.email, customerId: null }, orderBy: { createdAt: "asc" } }),
    db.campaignRecipient.findMany({ where: { OR: [{ customerId }, { email: c.email }] }, include: { campaign: { select: { name: true, subject: true } } } }),
    db.ticket.findMany({ where: { email: c.email, customerId: null }, include: { messages: { where: { authorType: { not: "note" } }, orderBy: { createdAt: "asc" } } } }),
    db.appointment.findMany({ where: { email: c.email, customerId: null } }),
  ]);
  const tickets = [...c.tickets, ...guestTickets];
  return {
    exportedAt: new Date().toISOString(),
    profile: {
      email: c.email, firstName: c.firstName, lastName: c.lastName, phone: c.phone, locale: c.locale, currency: c.currency,
      acceptsMarketing: c.acceptsMarketing, sizeProfile: c.sizeProfile, source: c.source, createdAt: iso(c.createdAt),
    },
    addresses: c.addresses.map(({ id: _id, customerId: _c, ...a }) => a),
    consents: [...c.consents, ...byEmailConsents].map((x) => ({ type: x.type, granted: x.granted, at: iso(x.createdAt), ip: x.ip })),
    wishlist: c.wishlistItems.map((w) => ({ product: w.product.title, slug: w.product.slug, savedAt: iso(w.createdAt) })),
    orders: c.orders.map((o) => ({
      number: o.number, placedAt: iso(o.createdAt), status: o.status, paymentStatus: o.paymentStatus, currency: o.currency,
      subtotal: str(o.subtotal), discount: str(o.discountTotal), shipping: str(o.shippingTotal), tax: str(o.taxTotal), total: str(o.grandTotal),
      shippingAddress: o.shippingAddress, billingAddress: o.billingAddress, giftMessage: o.giftMessage,
      items: o.items.map((i) => ({ title: i.title, sku: i.sku, quantity: i.quantity, unitPrice: str(i.unitPrice) })),
      shipments: o.shipments.map((s) => ({ carrier: s.carrier, trackingNumber: s.tracking, shippedAt: iso(s.shippedAt) })),
      payments: o.payments.map((p) => ({ provider: p.provider, status: p.status, amount: str(p.amount), currency: p.currency, at: iso(p.createdAt) })),
    })),
    reviews: c.reviews.map((r) => ({ rating: r.rating, title: r.title, body: r.body, status: r.status, at: iso(r.createdAt) })),
    appointments: [...c.appointments, ...guestAppointments].map((a) => ({ topic: a.topic, startsAt: iso(a.startsAt), status: a.status, name: a.name, phone: a.phone, timeZone: a.timeZone })),
    clientCare: tickets.map((t) => ({
      reference: `T-${t.number}`, subject: t.subject, status: t.status, channel: t.channel, openedAt: iso(t.createdAt),
      messages: t.messages.map((m) => ({ from: m.authorType === "customer" ? "you" : "Luxe Echo", body: m.body, at: iso(m.createdAt) })),
    })),
    emails: recipients.map((r) => ({ campaign: r.campaign.name, subject: r.campaign.subject, sentAt: iso(r.sentAt), openedAt: iso(r.openedAt), clickedAt: iso(r.clickedAt), unsubscribedAt: iso(r.unsubscribedAt) })),
  };
}

/**
 * Erases a client. Runs in one transaction; idempotent. `by` is the staff member for requests
 * handled in the admin, null when the client deletes their own account.
 */
export async function eraseCustomer(customerId: string, by: { staffId: string | null; ip?: string | null } = { staffId: null }) {
  const c = await db.customer.findUniqueOrThrow({ where: { id: customerId }, select: { email: true, deletedAt: true } });
  const email = c.email;
  const anon = erasedEmail(customerId);
  const removed = "[removed at the client's request]";
  const ticketIds = (await db.ticket.findMany({ where: { OR: [{ customerId }, { email }] }, select: { id: true } })).map((t) => t.id);
  const leadIds = (await db.lead.findMany({ where: { OR: [{ customerId }, { email }] }, select: { id: true } })).map((l) => l.id);
  await db.$transaction([
    db.session.deleteMany({ where: { customerId } }),
    db.address.deleteMany({ where: { customerId } }),
    db.wishlistItem.deleteMany({ where: { customerId } }),
    db.segmentMember.deleteMany({ where: { customerId } }),
    db.cart.deleteMany({ where: { customerId } }),
    db.authToken.deleteMany({ where: { email } }),
    db.emailLog.deleteMany({ where: { to: email } }),
    // Proof of consent is kept (it shows we asked), tied to the client id rather than the address.
    db.consent.updateMany({ where: { OR: [{ customerId }, { email }] }, data: { email: anon, ip: null } }),
    db.campaignRecipient.updateMany({ where: { OR: [{ customerId }, { email }] }, data: { email: anon } }),
    db.automationRun.updateMany({ where: { OR: [{ customerId }, { email }] }, data: { email: null } }),
    db.ticketMessage.updateMany({ where: { ticketId: { in: ticketIds } }, data: { body: removed, attachments: [] } }),
    db.ticket.updateMany({ where: { id: { in: ticketIds } }, data: { email: anon, name: null, phone: null, subject: removed } }),
    db.leadActivity.updateMany({ where: { leadId: { in: leadIds } }, data: { body: removed } }),
    db.lead.updateMany({ where: { id: { in: leadIds } }, data: { email: anon, name: removed, phone: null, notes: null, interest: null } }),
    db.appointment.updateMany({ where: { OR: [{ customerId }, { email }] }, data: { email: anon, name: removed, phone: null, notes: null, meetingUrl: null } }),
    db.review.updateMany({ where: { customerId }, data: { authorName: "A client", photos: [] } }),
    db.customer.update({
      where: { id: customerId },
      data: { email: anon, firstName: null, lastName: null, phone: null, passwordHash: null, acceptsMarketing: false, sizeProfile: Prisma.DbNull, notes: null, tags: [], source: null, deletedAt: c.deletedAt ?? new Date() },
    }),
    db.auditLog.create({ data: { actorId: by.staffId, action: "customer.erased", entity: "customer", entityId: customerId, ip: by.ip ?? null } }),
  ]);
}

/** Retention (privacy notice): Client Care conversations are anonymised three years after the last activity. */
export const TICKET_RETENTION_DAYS = 3 * 365;

export async function applyRetention(now = new Date()) {
  const cutoff = new Date(now.getTime() - TICKET_RETENTION_DAYS * 86_400_000);
  const old = await db.ticket.findMany({ where: { updatedAt: { lt: cutoff }, status: { in: ["resolved", "closed"] }, NOT: { subject: "[removed after the retention period]" } }, select: { id: true }, take: 500 });
  if (!old.length) return 0;
  const ids = old.map((t) => t.id);
  const removed = "[removed after the retention period]";
  await db.$transaction([
    db.ticketMessage.updateMany({ where: { ticketId: { in: ids } }, data: { body: removed, attachments: [] } }),
    db.ticket.updateMany({ where: { id: { in: ids } }, data: { name: null, phone: null, subject: removed } }),
  ]);
  return ids.length;
}
