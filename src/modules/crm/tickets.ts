import { Prisma } from "@prisma/client";
import { z } from "zod";
import { db } from "@/lib/db";
import { BRAND } from "@/lib/brand";
import { logger } from "@/lib/logger";
import { AdminError } from "@/lib/http/admin-error";
import { sign, verify } from "@/lib/security/sign";
import { queueEmail } from "../email/service";
import { audit } from "../staff/audit";
import { getRates } from "../catalog/service";
import { usdMinor } from "./rfm";
import { sendWhatsApp } from "./whatsapp";
import { SLA_HOURS, slaDue } from "./defaults";

export { SLA_HOURS, slaDue };

type Actor = { id: string; ip: string | null };

/**
 * Client Care tickets (DESIGN.md §8): email, web form, WhatsApp and phone; SLA per priority; saved replies;
 * the order beside the conversation; escalation when a response is overdue.
 */
export const CHANNELS = ["email", "form", "whatsapp", "phone"] as const;
/** Tickets opened by an automation carry this channel; the client is not emailed about them. */
export const ALL_CHANNELS = [...CHANNELS, "automation"] as const;
export const STATUSES = ["open", "pending", "resolved", "closed"] as const;
export const PRIORITIES = { 1: "Urgent", 2: "High", 3: "Normal", 4: "Low" } as const;
/** Hours allowed for the next staff response, by priority (calendar hours; Client Care answers seven days a week). */

export const ticketRef = (n: number) => `T-${n}`;
export const parseRef = (s: string) => {
  const m = /T-(\d{3,9})/i.exec(s);
  return m ? Number(m[1]) : null;
};

/** The client's link to the conversation: signed, so ticket numbers cannot be guessed. */
export const ticketKey = (id: string) => sign("ticket", id, 24);
export const verifyTicketKey = (id: string, key: string | null | undefined) => verify("ticket", id, key, 24);
export const ticketUrl = (t: { id: string; number: number }, locale = "en") => `${BRAND.siteUrl.replace(/\/$/, "")}/${locale}/client-care/messages/${t.number}?key=${ticketKey(t.id)}`;

/**
 * Starting priority: high for large orders (≥ $3,000), champions and clients tagged vip; normal otherwise.
 * `requested` (staff-created tickets) wins.
 */
export function startingPriority(o: { orderUsd?: number | null; rfmSegment?: string | null; tags?: string[]; requested?: number }) {
  if (o.requested) return o.requested;
  if ((o.orderUsd ?? 0) >= 3000 || o.rfmSegment === "champion" || o.tags?.includes("vip")) return 2;
  return 3;
}

/** {{first_name}}, {{order_number}}, {{ticket}} in saved replies. */
export function renderMacro(body: string, ctx: { firstName?: string | null; orderNumber?: string | null; ref: string }) {
  return body
    .replace(/\{\{\s*first_name\s*\}\}/g, ctx.firstName?.trim() || "")
    .replace(/\{\{\s*order_number\s*\}\}/g, ctx.orderNumber ?? "")
    .replace(/\{\{\s*ticket\s*\}\}/g, ctx.ref)
    .replace(/[ \t]+([,.])/g, "$1");
}

/* ── Creation ──────────────────────────────────────────────────────── */

export const contactSchema = z.object({
  name: z.string().trim().min(1).max(120),
  email: z.email().toLowerCase(),
  subject: z.string().trim().min(2).max(140),
  message: z.string().trim().min(5).max(5000),
  orderNumber: z.string().trim().toUpperCase().regex(/^LE-\d{4}-\d{4,}$/).nullish().or(z.literal("").transform(() => null)),
  locale: z.string().default("en"),
});

interface NewTicket {
  channel: (typeof ALL_CHANNELS)[number];
  subject: string;
  body: string;
  email?: string | null;
  name?: string | null;
  phone?: string | null;
  orderNumber?: string | null;
  priority?: number;
  locale?: string;
  /** Staff member logging a phone or WhatsApp conversation. */
  actor?: Actor;
}

export async function createTicket(t: NewTicket) {
  const email = t.email?.toLowerCase() ?? null;
  const customer = email ? await db.customer.findUnique({ where: { email }, select: { id: true, firstName: true, rfmSegment: true, tags: true } }) : null;
  // An order is linked only when it belongs to the same email address.
  const order = t.orderNumber ? await db.order.findUnique({ where: { number: t.orderNumber }, select: { id: true, email: true, grandTotal: true, currency: true } }) : null;
  const linked = order && (!email || order.email.toLowerCase() === email || t.actor) ? order : null;
  const rates = linked ? ((await getRates().catch(() => ({}))) as Record<string, string>) : {};
  const orderUsd = linked ? Number(usdMinor(linked.grandTotal, linked.currency, rates)) / 100 : null;
  const priority = startingPriority({ orderUsd, rfmSegment: customer?.rfmSegment, tags: customer?.tags, requested: t.priority });
  const now = new Date();
  const ticket = await db.$transaction(async (tx) => {
    const created = await tx.ticket.create({
      data: {
        channel: t.channel, subject: t.subject, email, name: t.name ?? customer?.firstName ?? null, phone: t.phone ?? null,
        customerId: customer?.id ?? null, orderId: linked?.id ?? null, priority, status: "open", slaDueAt: slaDue(priority, now),
        messages: { create: { authorType: t.actor ? "staff" : "customer", authorId: t.actor?.id ?? null, body: t.body, delivery: t.actor ? "logged" : null } },
      },
    });
    await audit({ actorId: t.actor?.id ?? null, action: "ticket.created", entity: "ticket", entityId: created.id, diff: { ref: ticketRef(created.number), channel: t.channel, priority }, ip: t.actor?.ip ?? null }, tx);
    return created;
  });
  if (email && (t.channel === "form" || t.channel === "email")) {
    await queueEmail({ to: email, template: "ticketReceived", data: { ref: ticketRef(ticket.number), name: ticket.name, subject: ticket.subject, url: ticketUrl(ticket, t.locale) }, dedupeKey: `ticket-received:${ticket.id}` });
  }
  return ticket;
}

/** A client's message: from the conversation page, an email reply or WhatsApp. Reopens the ticket and restarts the clock. */
export async function addClientMessage(ticketId: string, body: string) {
  const t = await db.ticket.findUniqueOrThrow({ where: { id: ticketId } });
  const now = new Date();
  await db.$transaction([
    db.ticketMessage.create({ data: { ticketId, authorType: "customer", body } }),
    db.ticket.update({ where: { id: ticketId }, data: { status: "open", slaDueAt: slaDue(t.priority, now), resolvedAt: null, escalationLevel: 0, escalatedAt: null } }),
  ]);
}

/* ── Inbound channels ──────────────────────────────────────────────── */

/** Inbound email: a reply carrying [T-1234] from the same address joins that ticket; anything else opens a new one. */
export async function receiveEmail(m: { from: string; name?: string | null; subject: string; text: string }) {
  const from = m.from.toLowerCase();
  const n = parseRef(m.subject);
  if (n) {
    const t = await db.ticket.findUnique({ where: { number: n } });
    if (t && t.email === from && t.status !== "closed") {
      await addClientMessage(t.id, stripQuoted(m.text));
      return { ticketId: t.id, threaded: true };
    }
  }
  const t = await createTicket({ channel: "email", subject: m.subject.replace(/^(re|fwd?):\s*/i, "").slice(0, 140) || "(no subject)", body: stripQuoted(m.text), email: from, name: m.name });
  return { ticketId: t.id, threaded: false };
}

/** Drops the quoted history below a reply ("On … wrote:" or lines starting with ">"). */
export function stripQuoted(text: string) {
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  const cut = lines.findIndex((l) => /^On .+wrote:\s*$/.test(l.trim()) || /^-{2,}\s*Original Message/i.test(l.trim()) || /^>/.test(l));
  return (cut > 0 ? lines.slice(0, cut) : lines).join("\n").trim().slice(0, 10_000) || text.trim().slice(0, 10_000);
}

/** Inbound WhatsApp: joins the client's open WhatsApp conversation or opens one. */
export async function receiveWhatsApp(m: { phone: string; name?: string | null; text: string }) {
  const open = await db.ticket.findFirst({ where: { channel: "whatsapp", phone: m.phone, status: { not: "closed" } }, orderBy: { createdAt: "desc" } });
  if (open) {
    await addClientMessage(open.id, m.text);
    return open.id;
  }
  const t = await createTicket({ channel: "whatsapp", subject: m.text.split("\n")[0]!.slice(0, 80) || "WhatsApp message", body: m.text, phone: m.phone, name: m.name });
  return t.id;
}

/* ── Staff actions ─────────────────────────────────────────────────── */

export const replySchema = z.object({
  body: z.string().trim().min(1).max(10_000),
  internal: z.boolean().default(false),
  status: z.enum(["open", "pending", "resolved"]).nullish(),
});

/** A staff reply goes to the client on the ticket's channel; an internal note stays in the admin. */
export async function replyToTicket(id: string, input: z.infer<typeof replySchema>, actor: Actor) {
  const t = await db.ticket.findUniqueOrThrow({ where: { id }, include: { customer: { select: { locale: true } } } });
  if (t.status === "closed") throw new AdminError("closed", "This ticket is closed. Reopen it to reply.", 409);
  const now = new Date();
  if (input.internal) {
    await db.$transaction(async (tx) => {
      await tx.ticketMessage.create({ data: { ticketId: id, authorType: "note", authorId: actor.id, body: input.body } });
      await audit({ actorId: actor.id, action: "ticket.note_added", entity: "ticket", entityId: id, ip: actor.ip }, tx);
    });
    return { delivery: "note" };
  }
  let delivery = "manual";
  if ((t.channel === "email" || t.channel === "form") && t.email) delivery = "sent:email";
  else if (t.channel === "whatsapp" && t.phone) delivery = (await sendWhatsApp(t.phone, input.body)) ? "sent:whatsapp" : "manual";
  else if (t.email) delivery = "sent:email";
  const status = input.status ?? "pending";
  const msg = await db.$transaction(async (tx) => {
    const m = await tx.ticketMessage.create({ data: { ticketId: id, authorType: "staff", authorId: actor.id, body: input.body, delivery } });
    await tx.ticket.update({
      where: { id },
      data: { status, firstResponseAt: t.firstResponseAt ?? now, slaDueAt: status === "open" ? slaDue(t.priority, now) : null, resolvedAt: status === "resolved" ? now : null, escalationLevel: 0, escalatedAt: null, assigneeId: t.assigneeId ?? actor.id },
    });
    await audit({ actorId: actor.id, action: "ticket.replied", entity: "ticket", entityId: id, diff: { delivery, status }, ip: actor.ip }, tx);
    return m;
  });
  if (delivery === "sent:email") {
    await queueEmail({ to: t.email!, template: "ticketReply", data: { ref: ticketRef(t.number), subject: t.subject, name: t.name, body: input.body, url: ticketUrl(t, t.customer?.locale ?? "en") }, dedupeKey: `ticket-reply:${msg.id}` });
  }
  return { delivery };
}

export const ticketUpdateSchema = z.object({
  status: z.enum(STATUSES).optional(),
  priority: z.number().int().min(1).max(4).optional(),
  assigneeId: z.uuid().nullable().optional(),
  orderNumber: z.string().trim().toUpperCase().nullable().optional(),
  tags: z.array(z.string().trim().toLowerCase().min(1).max(40)).max(20).optional(),
});

export async function updateTicket(id: string, input: z.infer<typeof ticketUpdateSchema>, actor: Actor) {
  return db.$transaction(async (tx) => {
    const t = await tx.ticket.findUniqueOrThrow({ where: { id } });
    const data: Prisma.TicketUncheckedUpdateInput = {};
    const diff: Record<string, unknown> = {};
    if (input.status && input.status !== t.status) {
      data.status = input.status;
      data.resolvedAt = input.status === "resolved" || input.status === "closed" ? (t.resolvedAt ?? new Date()) : null;
      data.slaDueAt = input.status === "open" ? slaDue(input.priority ?? t.priority) : null;
      diff.status = { from: t.status, to: input.status };
    }
    if (input.priority && input.priority !== t.priority) {
      data.priority = input.priority;
      // A new priority moves an open ticket's due time, measured from when the clock last started.
      if ((input.status ?? t.status) === "open" && t.slaDueAt) data.slaDueAt = new Date(t.slaDueAt.getTime() + ((SLA_HOURS[input.priority] ?? 24) - (SLA_HOURS[t.priority] ?? 24)) * 3_600_000);
      diff.priority = { from: t.priority, to: input.priority };
    }
    if (input.assigneeId !== undefined && input.assigneeId !== t.assigneeId) {
      if (input.assigneeId) {
        const staff = await tx.staffUser.findUnique({ where: { id: input.assigneeId } });
        if (!staff?.active) throw new AdminError("invalid_assignee", "Choose an active staff member.", 422);
      }
      data.assigneeId = input.assigneeId;
      diff.assignee = { from: t.assigneeId, to: input.assigneeId };
    }
    if (input.orderNumber !== undefined) {
      const order = input.orderNumber ? await tx.order.findUnique({ where: { number: input.orderNumber }, select: { id: true } }) : null;
      if (input.orderNumber && !order) throw new AdminError("unknown_order", `No order ${input.orderNumber}.`, 422);
      data.orderId = order?.id ?? null;
      diff.order = input.orderNumber;
    }
    if (input.tags) {
      data.tags = [...new Set(input.tags)].sort();
      diff.tags = data.tags;
    }
    if (!Object.keys(data).length) return t;
    const u = await tx.ticket.update({ where: { id }, data });
    await audit({ actorId: actor.id, action: "ticket.updated", entity: "ticket", entityId: id, diff: diff as Prisma.InputJsonValue, ip: actor.ip }, tx);
    return u;
  });
}

export const staffTicketSchema = z.object({
  channel: z.enum(["phone", "whatsapp", "email"]),
  subject: z.string().trim().min(2).max(140),
  body: z.string().trim().min(1).max(10_000),
  email: z.email().toLowerCase().nullish().or(z.literal("").transform(() => null)),
  phone: z.string().trim().regex(/^\+[1-9]\d{6,14}$/, "Use international format, e.g. +33612345678").nullish().or(z.literal("").transform(() => null)),
  name: z.string().trim().max(120).nullish(),
  orderNumber: z.string().trim().toUpperCase().nullish().or(z.literal("").transform(() => null)),
  priority: z.number().int().min(1).max(4).optional(),
}).refine((t) => t.email || t.phone, { message: "Give an email address or a phone number", path: ["email"] });

/* ── Queries ───────────────────────────────────────────────────────── */

export const TICKET_FILTERS = ["open", "mine", "unassigned", "overdue", "pending", "resolved", "all"] as const;

export async function listTickets(opts: { filter: (typeof TICKET_FILTERS)[number]; q?: string; staffId: string; page: number }) {
  const now = new Date();
  const where: Prisma.TicketWhereInput = {
    ...(opts.filter === "open" && { status: "open" }),
    ...(opts.filter === "mine" && { status: { in: ["open", "pending"] }, assigneeId: opts.staffId }),
    ...(opts.filter === "unassigned" && { status: "open", assigneeId: null }),
    ...(opts.filter === "overdue" && { status: "open", slaDueAt: { lt: now } }),
    ...(opts.filter === "pending" && { status: "pending" }),
    ...(opts.filter === "resolved" && { status: { in: ["resolved", "closed"] } }),
    ...(opts.q && { OR: [{ subject: { contains: opts.q, mode: "insensitive" } }, { email: { contains: opts.q.toLowerCase() } }, { name: { contains: opts.q, mode: "insensitive" } }, ...(parseRef(opts.q) ? [{ number: parseRef(opts.q)! }] : [])] }),
  };
  const [total, rows] = await Promise.all([
    db.ticket.count({ where }),
    db.ticket.findMany({
      where, skip: (opts.page - 1) * 30, take: 30,
      orderBy: opts.filter === "resolved" ? [{ updatedAt: "desc" }] : [{ priority: "asc" }, { slaDueAt: { sort: "asc", nulls: "last" } }, { createdAt: "asc" }],
      include: { assignee: { select: { name: true, email: true } }, order: { select: { number: true } }, _count: { select: { messages: true } } },
    }),
  ]);
  return { total, rows };
}

export async function getTicketForAdmin(id: string) {
  const t = await db.ticket.findUniqueOrThrow({
    where: { id },
    include: {
      assignee: { select: { id: true, name: true } },
      messages: { orderBy: { createdAt: "asc" } },
      customer: { select: { id: true, email: true, firstName: true, lastName: true, rfmSegment: true, lifetimeValue: true, orderCount: true, tags: true, locale: true } },
      order: { select: { id: true, number: true, status: true, grandTotal: true, currency: true, createdAt: true, trackingNumber: true, carrier: true, qcPhotoStatus: true, items: { select: { title: true, variantName: true, quantity: true } } } },
    },
  });
  const staffIds = [...new Set(t.messages.map((m) => m.authorId).filter((x): x is string => !!x))];
  const staff = await db.staffUser.findMany({ where: { id: { in: staffIds } }, select: { id: true, name: true } });
  const recentOrders = t.customerId || t.email
    ? await db.order.findMany({ where: t.customerId ? { customerId: t.customerId } : { email: t.email! }, orderBy: { createdAt: "desc" }, take: 5, select: { id: true, number: true, status: true, grandTotal: true, currency: true, createdAt: true } })
    : [];
  return { ...t, staffNames: Object.fromEntries(staff.map((s) => [s.id, s.name])), recentOrders };
}

/** The client's view: no internal notes, no staff surnames. */
export async function getTicketForClient(number: number, key: string | null) {
  const t = await db.ticket.findUnique({ where: { number }, include: { messages: { where: { authorType: { in: ["customer", "staff"] } }, orderBy: { createdAt: "asc" }, select: { id: true, authorType: true, body: true, createdAt: true } } } });
  if (!t || !verifyTicketKey(t.id, key)) return null;
  return { id: t.id, ref: ticketRef(t.number), subject: t.subject, status: t.status, messages: t.messages };
}

/* ── Escalation (worker, every 5 minutes) ──────────────────────────── */

/**
 * Overdue open tickets escalate in two steps: first the priority rises one level and a system note is
 * added; if still unanswered one more SLA period later, owners and managers are emailed.
 */
export async function escalateOverdueTickets(now = new Date()) {
  const overdue = await db.ticket.findMany({ where: { status: "open", slaDueAt: { lt: now }, escalationLevel: { lt: 2 } } });
  let n = 0;
  for (const t of overdue) {
    const overdueMs = now.getTime() - t.slaDueAt!.getTime();
    if (t.escalationLevel === 0) {
      const priority = Math.max(1, t.priority - 1);
      await db.$transaction([
        db.ticket.update({ where: { id: t.id }, data: { escalationLevel: 1, escalatedAt: now, priority } }),
        db.ticketMessage.create({ data: { ticketId: t.id, authorType: "system", body: `Response time passed. Priority raised to ${PRIORITIES[priority as 1]}.` } }),
        db.auditLog.create({ data: { action: "ticket.escalated", entity: "ticket", entityId: t.id, diff: { level: 1, priority } } }),
      ]);
      n++;
    } else if (overdueMs >= (SLA_HOURS[t.priority] ?? 24) * 3_600_000) {
      const leads = await db.staffUser.findMany({ where: { active: true, role: { in: ["owner", "manager"] } }, select: { email: true } });
      await db.$transaction([
        db.ticket.update({ where: { id: t.id }, data: { escalationLevel: 2, escalatedAt: now } }),
        db.ticketMessage.create({ data: { ticketId: t.id, authorType: "system", body: "Still unanswered. Owners and managers have been notified." } }),
        db.auditLog.create({ data: { action: "ticket.escalated", entity: "ticket", entityId: t.id, diff: { level: 2, notified: leads.length } } }),
      ]);
      for (const s of leads) {
        await queueEmail({ to: s.email, template: "ticketEscalated", data: { ref: ticketRef(t.number), subject: t.subject, overdueMinutes: Math.round(overdueMs / 60_000), url: `${BRAND.siteUrl.replace(/\/$/, "")}/admin/tickets/${t.id}` }, dedupeKey: `ticket-escalated:${t.id}:${s.email}:${t.escalatedAt?.toISOString() ?? "0"}` });
      }
      n++;
    }
  }
  if (n) logger.info("crm.tickets_escalated", { count: n });
  return n;
}

/* ── Macros ────────────────────────────────────────────────────────── */

export const macroSchema = z.object({ name: z.string().trim().min(2).max(80), body: z.string().trim().min(1).max(5000), setStatus: z.enum(["pending", "resolved"]).nullish() });

export async function saveMacro(id: string | null, input: z.infer<typeof macroSchema>, actor: Actor) {
  return db.$transaction(async (tx) => {
    const m = id ? await tx.ticketMacro.update({ where: { id }, data: { ...input, setStatus: input.setStatus ?? null } }) : await tx.ticketMacro.create({ data: { ...input, setStatus: input.setStatus ?? null } });
    await audit({ actorId: actor.id, action: id ? "macro.updated" : "macro.created", entity: "ticket_macro", entityId: m.id, diff: { name: m.name }, ip: actor.ip }, tx);
    return m;
  }).catch((err) => {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") throw new AdminError("duplicate", "A saved reply with this name exists.", 409);
    throw err;
  });
}

export async function deleteMacro(id: string, actor: Actor) {
  await db.$transaction(async (tx) => {
    const m = await tx.ticketMacro.delete({ where: { id } });
    await audit({ actorId: actor.id, action: "macro.deleted", entity: "ticket_macro", entityId: id, diff: { name: m.name }, ip: actor.ip }, tx);
  });
}
