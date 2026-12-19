import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { AdminError } from "@/lib/http/admin-error";
import { audit } from "../staff/audit";
import { describeRules, rulesSchema, segmentWhere, type RuleGroup } from "./rules";

type Actor = { id: string; ip: string | null };

export const segmentInputSchema = z.object({
  name: z.string().trim().min(2).max(80),
  description: z.string().trim().max(300).nullish(),
  rules: rulesSchema,
  isDynamic: z.boolean(),
});
export type SegmentInput = z.infer<typeof segmentInputSchema>;

const rulesOf = (s: { rules: Prisma.JsonValue }) => rulesSchema.parse(s.rules);

/** Count and a sample of the clients the rules match right now. */
export async function previewRules(rules: RuleGroup) {
  const where = segmentWhere(rules);
  const [count, sample] = await Promise.all([
    db.customer.count({ where }),
    db.customer.findMany({ where, take: 10, orderBy: { lifetimeValue: "desc" }, select: { id: true, email: true, firstName: true, lastName: true, rfmSegment: true, lifetimeValue: true, orderCount: true } }),
  ]);
  return { count, sample: sample.map((c) => ({ ...c, lifetimeValue: c.lifetimeValue.toFixed(2) })) };
}

/** Replaces the stored membership with the clients the rules match now. */
async function storeMembers(segmentId: string, rules: RuleGroup, tx: Prisma.TransactionClient) {
  const ids = (await tx.customer.findMany({ where: segmentWhere(rules), select: { id: true } })).map((c) => c.id);
  await tx.segmentMember.deleteMany({ where: { segmentId, customerId: { notIn: ids } } });
  await tx.segmentMember.createMany({ data: ids.map((customerId) => ({ segmentId, customerId })), skipDuplicates: true });
  await tx.segment.update({ where: { id: segmentId }, data: { memberCount: ids.length, computedAt: new Date() } });
  return ids.length;
}

export async function listSegments() {
  const rows = await db.segment.findMany({ orderBy: { name: "asc" }, include: { _count: { select: { campaigns: true } } } });
  return rows.map((s) => ({ ...s, summary: describeRules(rulesOf(s)) }));
}

export async function getSegment(id: string) {
  const s = await db.segment.findUniqueOrThrow({ where: { id } });
  return { ...s, rules: rulesOf(s) };
}

export async function createSegment(input: SegmentInput, actor: Actor) {
  return db.$transaction(async (tx) => {
    const s = await tx.segment.create({ data: { name: input.name, description: input.description ?? null, rules: input.rules as unknown as Prisma.InputJsonValue, isDynamic: input.isDynamic } });
    const members = await storeMembers(s.id, input.rules, tx);
    await audit({ actorId: actor.id, action: "segment.created", entity: "segment", entityId: s.id, diff: { name: input.name, rules: describeRules(input.rules), dynamic: input.isDynamic, members }, ip: actor.ip }, tx);
    return s;
  }, { timeout: 30_000 });
}

/** Saving a dynamic segment recalculates it; a static segment keeps its members until it is snapshotted again. */
export async function updateSegment(id: string, input: SegmentInput, actor: Actor) {
  return db.$transaction(async (tx) => {
    const before = await tx.segment.findUniqueOrThrow({ where: { id } });
    const s = await tx.segment.update({ where: { id }, data: { name: input.name, description: input.description ?? null, rules: input.rules as unknown as Prisma.InputJsonValue, isDynamic: input.isDynamic } });
    const members = input.isDynamic ? await storeMembers(id, input.rules, tx) : before.memberCount;
    await audit({ actorId: actor.id, action: "segment.updated", entity: "segment", entityId: id, diff: { name: input.name, rules: { from: describeRules(rulesOf(before)), to: describeRules(input.rules) }, dynamic: input.isDynamic, members }, ip: actor.ip }, tx);
    return s;
  }, { timeout: 30_000 });
}

/** Recalculates (dynamic) or re-snapshots (static) a segment on demand. */
export async function refreshSegment(id: string, actor: Actor) {
  return db.$transaction(async (tx) => {
    const s = await tx.segment.findUniqueOrThrow({ where: { id } });
    const members = await storeMembers(id, rulesOf(s), tx);
    await audit({ actorId: actor.id, action: s.isDynamic ? "segment.recalculated" : "segment.snapshot", entity: "segment", entityId: id, diff: { members }, ip: actor.ip }, tx);
    return members;
  }, { timeout: 30_000 });
}

export async function deleteSegment(id: string, actor: Actor) {
  const used = await db.campaign.count({ where: { segmentId: id, status: { in: ["scheduled", "sending"] } } });
  if (used) throw new AdminError("in_use", "A scheduled campaign uses this segment.", 409);
  await db.$transaction(async (tx) => {
    const s = await tx.segment.delete({ where: { id } });
    await audit({ actorId: actor.id, action: "segment.deleted", entity: "segment", entityId: id, diff: { name: s.name }, ip: actor.ip }, tx);
  });
}

/** Adds one client to a static segment (automation action). Dynamic segments are rule-driven and are left alone. */
export async function addToStaticSegment(segmentId: string, customerId: string) {
  const s = await db.segment.findUnique({ where: { id: segmentId } });
  if (!s || s.isDynamic) return false;
  await db.segmentMember.createMany({ data: [{ segmentId, customerId }], skipDuplicates: true });
  await db.segment.update({ where: { id: segmentId }, data: { memberCount: await db.segmentMember.count({ where: { segmentId } }) } });
  return true;
}

/** Daily job: recalculates every dynamic segment. Static segments are snapshots and stay as they are. */
export async function recalcDynamicSegments() {
  const segments = await db.segment.findMany({ where: { isDynamic: true } });
  for (const s of segments) {
    try {
      await db.$transaction((tx) => storeMembers(s.id, rulesOf(s), tx), { timeout: 60_000 });
    } catch (err) {
      logger.error("crm.segment_recalc_failed", { segmentId: s.id, err: String(err) });
    }
  }
  return segments.length;
}

export async function segmentMembers(id: string, page = 1) {
  const where: Prisma.CustomerWhereInput = { segmentMembers: { some: { segmentId: id } } };
  const [total, rows] = await Promise.all([
    db.customer.count({ where }),
    db.customer.findMany({ where, skip: (page - 1) * 50, take: 50, orderBy: { lifetimeValue: "desc" }, select: { id: true, email: true, firstName: true, lastName: true, rfmSegment: true, lifetimeValue: true, orderCount: true, acceptsMarketing: true } }),
  ]);
  return { total, rows: rows.map((c) => ({ ...c, lifetimeValue: c.lifetimeValue.toFixed(2) })) };
}
