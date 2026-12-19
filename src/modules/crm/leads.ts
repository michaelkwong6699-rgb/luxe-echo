import { Prisma } from "@prisma/client";
import { z } from "zod";
import { db } from "@/lib/db";
import { AdminError } from "@/lib/http/admin-error";
import { audit } from "../staff/audit";

type Actor = { id: string; ip: string | null };

/** Lead pipeline for made-to-order and VIP clients (DESIGN.md §8): six stages, an activity timeline per lead. */
export const STAGES = ["new", "contacted", "qualified", "quoted", "won", "lost"] as const;
export type Stage = (typeof STAGES)[number];
export const STAGE_LABELS: Record<Stage, string> = { new: "New", contacted: "Contacted", qualified: "Qualified", quoted: "Quoted", won: "Won", lost: "Lost" };
export const ACTIVITY_TYPES = ["call", "email", "whatsapp", "meeting", "note"] as const;
export const SOURCES = ["appointment", "client_care", "referral", "event", "website", "other"] as const;

const money = z.union([z.string(), z.number()]).transform(String).pipe(z.string().regex(/^\d{1,9}(\.\d{1,2})?$/, "Use an amount like 4800")).nullish().or(z.literal("").transform(() => null));

export const leadInputSchema = z.object({
  name: z.string().trim().min(1).max(120),
  email: z.email().toLowerCase().nullish().or(z.literal("").transform(() => null)),
  phone: z.string().trim().max(30).nullish(),
  interest: z.string().trim().max(300).nullish(),
  source: z.enum(SOURCES),
  value: money,
  ownerId: z.uuid().nullish(),
  notes: z.string().trim().max(5000).nullish(),
});
export type LeadInput = z.infer<typeof leadInputSchema>;

async function linkCustomer(tx: Prisma.TransactionClient, email: string | null | undefined) {
  return email ? ((await tx.customer.findUnique({ where: { email }, select: { id: true } }))?.id ?? null) : null;
}

export async function board() {
  const leads = await db.lead.findMany({ orderBy: [{ position: "asc" }, { stageAt: "asc" }], include: { owner: { select: { name: true } }, _count: { select: { activities: true } } } });
  return STAGES.map((stage) => {
    const rows = leads.filter((l) => l.stage === stage);
    const total = rows.reduce((n, l) => n + Number(l.value ?? 0), 0);
    return { stage, label: STAGE_LABELS[stage], total, leads: rows.map((l) => ({ ...l, value: l.value?.toFixed(2) ?? null })) };
  });
}

export async function getLead(id: string) {
  const l = await db.lead.findUniqueOrThrow({ where: { id }, include: { owner: { select: { id: true, name: true } }, customer: { select: { id: true, email: true, orderCount: true, lifetimeValue: true, rfmSegment: true } }, activities: { orderBy: { createdAt: "desc" }, include: { staff: { select: { name: true } } } } } });
  return { ...l, value: l.value?.toFixed(2) ?? null };
}

export async function createLead(input: LeadInput, actor: Actor) {
  return db.$transaction(async (tx) => {
    const l = await tx.lead.create({ data: { name: input.name, email: input.email ?? null, phone: input.phone ?? null, interest: input.interest ?? null, source: input.source, value: input.value ?? null, ownerId: input.ownerId ?? actor.id, notes: input.notes ?? null, customerId: await linkCustomer(tx, input.email) } });
    await audit({ actorId: actor.id, action: "lead.created", entity: "lead", entityId: l.id, diff: { name: l.name, source: l.source, value: input.value ?? null }, ip: actor.ip }, tx);
    return l;
  });
}

export async function updateLead(id: string, input: LeadInput, actor: Actor) {
  return db.$transaction(async (tx) => {
    const before = await tx.lead.findUniqueOrThrow({ where: { id } });
    const l = await tx.lead.update({ where: { id }, data: { name: input.name, email: input.email ?? null, phone: input.phone ?? null, interest: input.interest ?? null, source: input.source, value: input.value ?? null, ownerId: input.ownerId ?? before.ownerId, notes: input.notes ?? null, customerId: await linkCustomer(tx, input.email) } });
    await audit({ actorId: actor.id, action: "lead.updated", entity: "lead", entityId: id, diff: { name: l.name, value: { from: before.value?.toFixed(2) ?? null, to: input.value ?? null } }, ip: actor.ip }, tx);
    return l;
  });
}

export const moveSchema = z.object({ stage: z.enum(STAGES), position: z.number().int().min(0).max(100_000).optional() });

/** Moves a lead to a stage (drag and drop or the stage menu). The time in stage restarts. */
export async function moveLead(id: string, input: z.infer<typeof moveSchema>, actor: Actor) {
  return db.$transaction(async (tx) => {
    const before = await tx.lead.findUniqueOrThrow({ where: { id } });
    const changed = before.stage !== input.stage;
    const l = await tx.lead.update({ where: { id }, data: { stage: input.stage, position: input.position ?? before.position, ...(changed && { stageAt: new Date() }) } });
    if (changed) {
      await tx.leadActivity.create({ data: { leadId: id, staffId: actor.id, type: "stage", body: `${STAGE_LABELS[before.stage as Stage]} → ${STAGE_LABELS[input.stage]}` } });
      await audit({ actorId: actor.id, action: "lead.moved", entity: "lead", entityId: id, diff: { from: before.stage, to: input.stage }, ip: actor.ip }, tx);
    }
    return l;
  });
}

export const activitySchema = z.object({ type: z.enum(ACTIVITY_TYPES), body: z.string().trim().min(1).max(5000) });

export async function addActivity(id: string, input: z.infer<typeof activitySchema>, actor: Actor) {
  return db.$transaction(async (tx) => {
    await tx.lead.findUniqueOrThrow({ where: { id } });
    const a = await tx.leadActivity.create({ data: { leadId: id, staffId: actor.id, type: input.type, body: input.body } });
    await tx.lead.update({ where: { id }, data: { updatedAt: new Date() } });
    await audit({ actorId: actor.id, action: "lead.activity_added", entity: "lead", entityId: id, diff: { type: input.type }, ip: actor.ip }, tx);
    return a;
  });
}

export async function deleteLead(id: string, actor: Actor) {
  await db.$transaction(async (tx) => {
    const l = await tx.lead.delete({ where: { id } });
    await audit({ actorId: actor.id, action: "lead.deleted", entity: "lead", entityId: id, diff: { name: l.name }, ip: actor.ip }, tx);
  });
}

/** Creates a lead from an appointment (made-to-order conversations usually start there). */
export async function leadFromAppointment(appointmentId: string, actor: Actor) {
  const a = await db.appointment.findUniqueOrThrow({ where: { id: appointmentId } });
  const existing = await db.lead.findFirst({ where: { email: a.email, stage: { notIn: ["won", "lost"] } } });
  if (existing) throw new AdminError("exists", "This client already has an open lead.", 409);
  return createLead({ name: a.name, email: a.email, phone: a.phone, interest: a.notes?.slice(0, 300) ?? null, source: "appointment", value: null, ownerId: a.staffId, notes: null }, actor);
}
