import { Prisma } from "@prisma/client";
import { z } from "zod";
import { db } from "@/lib/db";
import { BRAND } from "@/lib/brand";
import { logger } from "@/lib/logger";
import { AdminError } from "@/lib/http/admin-error";
import { sign, verify } from "@/lib/security/sign";
import { queueEmail } from "../email/service";
import { audit } from "../staff/audit";
import { readSetting, writeSetting } from "../settings/service";
import { buildIcs } from "./ics";
import { addDays, formatWhen, isTimeZone, zonedDate, zonedToUtc } from "./time";
import { emitTrigger } from "./automations";
import { AVAILABILITY_KEY, DEFAULT_AVAILABILITY as DEFAULTS } from "./defaults";

type Actor = { id: string; ip: string | null };

/**
 * Client Care appointments (DESIGN.md §8): the client picks a free slot, Client Care confirms and sends a
 * calendar invitation with the video link; reminders the day before; completion feeds automations.
 */
export const TOPICS = ["choosing", "fit", "made_to_order", "aftercare"] as const;
export const TOPIC_LABELS: Record<(typeof TOPICS)[number], string> = { choosing: "Choosing a piece", fit: "Fit and sizing", made_to_order: "Made to order", aftercare: "Aftercare and repairs" };
export const ACTIVE = ["requested", "confirmed"];
const DAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"] as const;

const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use HH:MM");
export const availabilitySchema = z.object({
  timeZone: z.string().refine(isTimeZone, "Unknown time zone"),
  slotMinutes: z.number().int().refine((n) => [20, 30, 45, 60].includes(n), "20, 30, 45 or 60 minutes"),
  /** Appointments that may share one slot (number of advisors). */
  capacity: z.number().int().min(1).max(10),
  leadHours: z.number().int().min(0).max(168),
  horizonDays: z.number().int().min(1).max(90),
  hours: z.object(Object.fromEntries(DAYS.map((d) => [d, z.array(z.object({ start: hhmm, end: hhmm }).refine((r) => r.start < r.end, "End after start")).max(4)])) as Record<(typeof DAYS)[number], z.ZodArray<z.ZodObject<{ start: typeof hhmm; end: typeof hhmm }>>>),
});
export type Availability = z.infer<typeof availabilitySchema>;

export const DEFAULT_AVAILABILITY: Availability = DEFAULTS;
export { AVAILABILITY_KEY };
export const getAvailability = async () => (await readSetting(AVAILABILITY_KEY, availabilitySchema)) ?? DEFAULT_AVAILABILITY;

export async function saveAvailability(input: Availability, actor: Actor) {
  await db.$transaction(async (tx) => {
    await writeSetting(tx, AVAILABILITY_KEY, input as unknown as Prisma.InputJsonValue);
    await audit({ actorId: actor.id, action: "appointments.availability_saved", entity: "setting", entityId: AVAILABILITY_KEY, diff: input as unknown as Prisma.InputJsonValue, ip: actor.ip }, tx);
  });
}

/** Every slot start in [fromYmd, fromYmd + days) in the house's zone, ignoring bookings. Pure. */
export function slotStarts(a: Availability, fromYmd: string, days: number, now: Date) {
  const earliest = now.getTime() + a.leadHours * 3_600_000;
  const latest = now.getTime() + a.horizonDays * 86_400_000;
  const out: Date[] = [];
  for (let i = 0; i < days; i++) {
    const ymd = addDays(fromYmd, i);
    const weekday = zonedDate(zonedToUtc(ymd, "12:00", a.timeZone), a.timeZone).weekday;
    for (const r of a.hours[DAYS[weekday]!]) {
      const end = zonedToUtc(ymd, r.end, a.timeZone).getTime();
      for (let t = zonedToUtc(ymd, r.start, a.timeZone).getTime(); t + a.slotMinutes * 60_000 <= end; t += a.slotMinutes * 60_000) {
        if (t >= earliest && t <= latest) out.push(new Date(t));
      }
    }
  }
  return out;
}

/** Free slots: slot starts minus those already at capacity. */
export async function freeSlots(fromYmd: string | null, days: number, now = new Date(), excludeId?: string) {
  const a = await getAvailability();
  const start = fromYmd ?? zonedDate(now, a.timeZone).ymd;
  const starts = slotStarts(a, start, Math.min(days, 31), now);
  if (!starts.length) return { timeZone: a.timeZone, slotMinutes: a.slotMinutes, slots: [] as string[] };
  const booked = await db.appointment.groupBy({
    by: ["startsAt"],
    where: { status: { in: ACTIVE }, startsAt: { gte: starts[0], lte: starts.at(-1) }, ...(excludeId && { id: { not: excludeId } }) },
    _count: true,
  });
  const taken = new Map(booked.map((b) => [b.startsAt.getTime(), b._count]));
  return { timeZone: a.timeZone, slotMinutes: a.slotMinutes, slots: starts.filter((s) => (taken.get(s.getTime()) ?? 0) < a.capacity).map((s) => s.toISOString()) };
}

/** The client's signed link to view, move or cancel the appointment. */
export const appointmentKey = (id: string) => sign("appointment", id, 24);
export const verifyAppointmentKey = (id: string, key: string | null | undefined) => verify("appointment", id, key, 24);
export const appointmentUrl = (a: { id: string; locale: string }) => `${BRAND.siteUrl.replace(/\/$/, "")}/${a.locale}/client-care/appointment/${a.id}?key=${appointmentKey(a.id)}`;
export const bookingUrl = (locale = "en") => `${BRAND.siteUrl.replace(/\/$/, "")}/${locale}/client-care/appointment`;

/** Locks a slot for the length of the transaction so two clients cannot both take its last place. */
async function lockSlot(tx: Prisma.TransactionClient, startsAt: Date) {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`appointment:${startsAt.toISOString()}`}))`;
}

async function assertBookable(tx: Prisma.TransactionClient, startsAt: Date, excludeId?: string) {
  const a = await getAvailability();
  const ymd = zonedDate(startsAt, a.timeZone).ymd;
  const valid = slotStarts(a, ymd, 1, new Date()).some((s) => s.getTime() === startsAt.getTime());
  if (!valid) throw new AdminError("slot_unavailable", "This time is no longer available. Please choose another.", 409);
  const count = await tx.appointment.count({ where: { startsAt, status: { in: ACTIVE }, ...(excludeId && { id: { not: excludeId } }) } });
  if (count >= a.capacity) throw new AdminError("slot_unavailable", "This time is no longer available. Please choose another.", 409);
  return a;
}

export const bookingSchema = z.object({
  name: z.string().trim().min(1).max(120),
  email: z.email().toLowerCase(),
  phone: z.string().trim().max(30).nullish(),
  topic: z.enum(TOPICS),
  startsAt: z.iso.datetime(),
  timeZone: z.string().max(64).refine(isTimeZone, "Unknown time zone").catch("UTC"),
  notes: z.string().trim().max(1000).nullish(),
  locale: z.string().default("en"),
});

function icsFor(a: { id: string; sequence: number; startsAt: Date; durationMin: number; topic: string; meetingUrl: string | null; email: string; name: string; locale: string }, method: "REQUEST" | "CANCEL") {
  return buildIcs({
    uid: `${a.id}@${new URL(BRAND.siteUrl).hostname}`, sequence: a.sequence, method, start: a.startsAt, durationMin: a.durationMin,
    summary: `${BRAND.name} Client Care: ${TOPIC_LABELS[a.topic as keyof typeof TOPIC_LABELS] ?? a.topic}`,
    description: `${a.meetingUrl ? `Video call: ${a.meetingUrl}\n` : ""}Change or cancel: ${appointmentUrl(a)}`,
    url: a.meetingUrl, attendee: { email: a.email, name: a.name },
  });
}

export async function requestAppointment(input: z.infer<typeof bookingSchema>, ip: string | null | undefined) {
  const startsAt = new Date(input.startsAt);
  const customer = await db.customer.findUnique({ where: { email: input.email }, select: { id: true } });
  const appt = await db.$transaction(async (tx) => {
    await lockSlot(tx, startsAt);
    const a = await assertBookable(tx, startsAt);
    const created = await tx.appointment.create({
      data: { email: input.email, name: input.name, phone: input.phone ?? null, topic: input.topic, startsAt, durationMin: a.slotMinutes, timeZone: input.timeZone, locale: input.locale, notes: input.notes ?? null, customerId: customer?.id ?? null, status: "requested" },
    });
    await audit({ actorId: null, action: "appointment.requested", entity: "appointment", entityId: created.id, diff: { at: startsAt.toISOString(), topic: input.topic }, ip: ip ?? null }, tx);
    return created;
  });
  await queueEmail({ to: appt.email, template: "appointmentRequested", data: { name: appt.name, when: formatWhen(appt.startsAt, appt.timeZone), topic: TOPIC_LABELS[input.topic], url: appointmentUrl(appt) }, dedupeKey: `appointment-requested:${appt.id}` });
  return appt;
}

async function sendConfirmation(id: string, updated: boolean) {
  const a = await db.appointment.findUniqueOrThrow({ where: { id }, include: { staff: { select: { name: true } } } });
  await queueEmail({
    to: a.email, template: "appointmentConfirmed",
    data: { name: a.name, when: formatWhen(a.startsAt, a.timeZone), topic: TOPIC_LABELS[a.topic as keyof typeof TOPIC_LABELS] ?? a.topic, with: a.staff?.name?.split(" ")[0] ?? null, meetingUrl: a.meetingUrl, url: appointmentUrl(a), ics: icsFor(a, "REQUEST"), updated },
    dedupeKey: `appointment-confirmed:${a.id}:${a.sequence}`,
  });
}

export const confirmSchema = z.object({ staffId: z.uuid().nullish(), meetingUrl: z.url().refine((u) => u.startsWith("https://"), "Use an https:// link").nullish() });

export async function confirmAppointment(id: string, input: z.infer<typeof confirmSchema>, actor: Actor) {
  await db.$transaction(async (tx) => {
    const a = await tx.appointment.findUniqueOrThrow({ where: { id } });
    if (a.status !== "requested" && a.status !== "confirmed") throw new AdminError("invalid_state", `A ${a.status} appointment cannot be confirmed.`, 409);
    if (input.staffId && !(await tx.staffUser.findFirst({ where: { id: input.staffId, active: true } }))) throw new AdminError("invalid_staff", "Choose an active staff member.", 422);
    await tx.appointment.update({ where: { id }, data: { status: "confirmed", confirmedAt: a.confirmedAt ?? new Date(), staffId: input.staffId ?? a.staffId ?? actor.id, meetingUrl: input.meetingUrl ?? a.meetingUrl, sequence: a.status === "confirmed" ? a.sequence + 1 : a.sequence } });
    await audit({ actorId: actor.id, action: "appointment.confirmed", entity: "appointment", entityId: id, diff: { staffId: input.staffId ?? a.staffId ?? actor.id, meetingUrl: input.meetingUrl ?? a.meetingUrl }, ip: actor.ip }, tx);
  });
  await sendConfirmation(id, false);
}

/** Moves an appointment (staff or client). A confirmed one gets an updated invitation. */
export async function rescheduleAppointment(id: string, startsAtIso: string, actor: Actor | null, ip?: string | null) {
  const startsAt = new Date(startsAtIso);
  const a = await db.$transaction(async (tx) => {
    const before = await tx.appointment.findUniqueOrThrow({ where: { id } });
    if (!ACTIVE.includes(before.status)) throw new AdminError("invalid_state", `A ${before.status} appointment cannot be moved.`, 409);
    await lockSlot(tx, startsAt);
    await assertBookable(tx, startsAt, id);
    const u = await tx.appointment.update({ where: { id }, data: { startsAt, sequence: before.sequence + 1, reminderSentAt: null } });
    await audit({ actorId: actor?.id ?? null, action: "appointment.rescheduled", entity: "appointment", entityId: id, diff: { from: before.startsAt.toISOString(), to: startsAt.toISOString(), by: actor ? "staff" : "client" }, ip: actor?.ip ?? ip ?? null }, tx);
    return u;
  });
  if (a.status === "confirmed") await sendConfirmation(id, true);
  else await queueEmail({ to: a.email, template: "appointmentRequested", data: { name: a.name, when: formatWhen(a.startsAt, a.timeZone), topic: TOPIC_LABELS[a.topic as keyof typeof TOPIC_LABELS] ?? a.topic, url: appointmentUrl(a) }, dedupeKey: `appointment-requested:${a.id}:${a.sequence}` });
  return a;
}

export async function cancelAppointment(id: string, actor: Actor | null, ip?: string | null) {
  const a = await db.$transaction(async (tx) => {
    const before = await tx.appointment.findUniqueOrThrow({ where: { id } });
    if (!ACTIVE.includes(before.status)) throw new AdminError("invalid_state", `This appointment is already ${before.status}.`, 409);
    const u = await tx.appointment.update({ where: { id }, data: { status: "cancelled", sequence: before.sequence + 1 } });
    await audit({ actorId: actor?.id ?? null, action: "appointment.cancelled", entity: "appointment", entityId: id, diff: { by: actor ? "staff" : "client" }, ip: actor?.ip ?? ip ?? null }, tx);
    return u;
  });
  await queueEmail({ to: a.email, template: "appointmentCancelled", data: { name: a.name, when: formatWhen(a.startsAt, a.timeZone), url: bookingUrl(a.locale), ics: icsFor(a, "CANCEL") }, dedupeKey: `appointment-cancelled:${a.id}` });
}

export const outcomeSchema = z.object({ outcome: z.enum(["completed", "no_show"]), notes: z.string().trim().max(5000).nullish() });

export async function recordOutcome(id: string, input: z.infer<typeof outcomeSchema>, actor: Actor) {
  const a = await db.$transaction(async (tx) => {
    const before = await tx.appointment.findUniqueOrThrow({ where: { id } });
    if (before.status !== "confirmed") throw new AdminError("invalid_state", "Only a confirmed appointment can be completed.", 409);
    if (before.startsAt.getTime() > Date.now()) throw new AdminError("too_early", "This appointment has not started yet.", 409);
    const u = await tx.appointment.update({ where: { id }, data: { status: input.outcome, notes: input.notes ?? before.notes } });
    await audit({ actorId: actor.id, action: `appointment.${input.outcome}`, entity: "appointment", entityId: id, ip: actor.ip }, tx);
    return u;
  });
  if (input.outcome === "completed") await emitTrigger("appointment.completed", { subjectKey: `appointment:${a.id}`, email: a.email, customerId: a.customerId, context: { topic: a.topic } });
}

export async function updateNotes(id: string, notes: string | null, actor: Actor) {
  await db.$transaction(async (tx) => {
    await tx.appointment.update({ where: { id }, data: { notes } });
    await audit({ actorId: actor.id, action: "appointment.notes_updated", entity: "appointment", entityId: id, diff: { notes: notes ? "…" : null }, ip: actor.ip }, tx);
  });
}

export const APPOINTMENT_FILTERS = ["upcoming", "requested", "today", "past", "cancelled"] as const;

export async function listAppointments(filter: (typeof APPOINTMENT_FILTERS)[number], now = new Date()) {
  const dayStart = new Date(now);
  dayStart.setUTCHours(0, 0, 0, 0);
  const where: Prisma.AppointmentWhereInput =
    filter === "requested" ? { status: "requested" }
    : filter === "today" ? { status: { in: ACTIVE }, startsAt: { gte: dayStart, lt: new Date(dayStart.getTime() + 86_400_000) } }
    : filter === "past" ? { startsAt: { lt: now }, status: { in: ["confirmed", "completed", "no_show"] } }
    : filter === "cancelled" ? { status: "cancelled" }
    : { status: { in: ACTIVE }, startsAt: { gte: now } };
  return db.appointment.findMany({ where, orderBy: { startsAt: filter === "past" || filter === "cancelled" ? "desc" : "asc" }, take: 200, include: { staff: { select: { name: true } }, customer: { select: { id: true, orderCount: true, rfmSegment: true } } } });
}

/** Worker (every 15 minutes): one reminder for confirmed appointments starting within 24 hours. */
export async function sendAppointmentReminders(now = new Date()) {
  const due = await db.appointment.findMany({ where: { status: "confirmed", reminderSentAt: null, startsAt: { gt: now, lte: new Date(now.getTime() + 24 * 3_600_000) } } });
  for (const a of due) {
    // Skip appointments confirmed within the last two hours: the confirmation has just gone out.
    if (a.confirmedAt && now.getTime() - a.confirmedAt.getTime() < 2 * 3_600_000) continue;
    await queueEmail({ to: a.email, template: "appointmentReminder", data: { name: a.name, when: formatWhen(a.startsAt, a.timeZone), meetingUrl: a.meetingUrl, url: appointmentUrl(a) }, dedupeKey: `appointment-reminder:${a.id}:${a.sequence}` });
    await db.appointment.update({ where: { id: a.id }, data: { reminderSentAt: now } });
  }
  if (due.length) logger.info("crm.appointment_reminders", { count: due.length });
  return due.length;
}

/** For the client's page: what they may see and do. */
export async function getAppointmentForClient(id: string, key: string | null) {
  if (!verifyAppointmentKey(id, key)) return null;
  const a = await db.appointment.findUnique({ where: { id } });
  if (!a) return null;
  return { id: a.id, name: a.name, topic: a.topic, startsAt: a.startsAt.toISOString(), durationMin: a.durationMin, status: a.status, meetingUrl: a.status === "confirmed" ? a.meetingUrl : null, timeZone: a.timeZone, canChange: ACTIVE.includes(a.status) && a.startsAt.getTime() > Date.now() };
}

export const icsForClient = async (id: string) => {
  const a = await db.appointment.findUniqueOrThrow({ where: { id } });
  return icsFor(a, a.status === "cancelled" ? "CANCEL" : "REQUEST");
};
