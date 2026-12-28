import { Prisma } from "@prisma/client";
import { z } from "zod";
import { db } from "@/lib/db";
import { BRAND } from "@/lib/brand";
import { logger } from "@/lib/logger";
import { getQueue, queueAvailable, QUEUES } from "@/lib/queue";
import { unsubscribeToken } from "@/lib/security/sign";
import { queueEmail } from "../email/service";
import { audit } from "../staff/audit";
import { personalise } from "./blocks";
import { compileRules, describeRules, EMPTY_RULES, rulesSchema, type RuleGroup } from "./rules";

type Actor = { id: string; ip: string | null };

/**
 * Automations (DESIGN.md §8): trigger → conditions (the segment rule engine, evaluated on the client)
 * → actions. Each automation runs at most once per subject (an order, a cart, an appointment...).
 */
export const TRIGGERS = {
  "customer.registered": "A client creates an account",
  "cart.abandoned": "A bag is left (4 hours after the last change)",
  "order.delivered": "An order is delivered",
  "review.low_rating": "A review of 1 or 2 stars is submitted",
  "return.approved": "A return is approved",
  "appointment.completed": "A Client Care appointment is completed",
} as const;
export type Trigger = keyof typeof TRIGGERS;

const urlOrPath = z.string().trim().max(500).refine((u) => /^https:\/\//.test(u) || u.startsWith("/"), "Use https:// or a path");

export const actionSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("send_email"),
    subject: z.string().trim().min(2).max(140),
    heading: z.string().trim().min(1).max(80),
    body: z.string().trim().min(1).max(5000),
    ctaLabel: z.string().trim().max(40).nullish(),
    ctaUrl: urlOrPath.nullish(),
    /** Marketing messages need consent and carry an unsubscribe link; service messages do not. */
    marketing: z.boolean().default(true),
  }),
  z.object({ type: z.literal("add_tag"), tag: z.string().trim().toLowerCase().min(1).max(40) }),
  z.object({ type: z.literal("create_ticket"), subject: z.string().trim().min(2).max(140), priority: z.number().int().min(1).max(4).default(3) }),
  z.object({ type: z.literal("add_to_segment"), segmentId: z.uuid() }),
]);
export type Action = z.infer<typeof actionSchema>;

export const automationInputSchema = z.object({
  name: z.string().trim().min(2).max(120),
  trigger: z.enum(Object.keys(TRIGGERS) as [Trigger, ...Trigger[]]),
  conditions: rulesSchema.default(EMPTY_RULES),
  actions: z.array(actionSchema).min(1, "Add at least one action").max(5),
  delayMinutes: z.number().int().min(0).max(60 * 24 * 60),
  enabled: z.boolean(),
});
export type AutomationInput = z.infer<typeof automationInputSchema>;

export interface TriggerEvent {
  /** Identifies what fired, e.g. order:<id>. One run per automation and subject. */
  subjectKey: string;
  email?: string | null;
  customerId?: string | null;
  context?: Record<string, string | number | null>;
}

/** Whether the client matches the conditions. Without a client record only an empty rule set matches. */
export async function matchesConditions(rules: RuleGroup, customerId: string | null | undefined) {
  if (!rules.rules.length) return true;
  if (!customerId) return false;
  return (await db.customer.count({ where: { AND: [{ id: customerId, deletedAt: null }, compileRules(rules)] } })) > 0;
}

/**
 * Called where the event happens. Never throws: an automation problem must not break the order,
 * the sign-up or the appointment that fired it.
 */
export async function emitTrigger(trigger: Trigger, ev: TriggerEvent) {
  try {
    const autos = await db.automation.findMany({ where: { trigger, enabled: true } });
    if (!autos.length) return 0;
    let customerId = ev.customerId ?? null;
    if (!customerId && ev.email) customerId = (await db.customer.findUnique({ where: { email: ev.email.toLowerCase() }, select: { id: true } }))?.id ?? null;
    let started = 0;
    for (const a of autos) {
      const runAt = new Date(Date.now() + a.delayMinutes * 60_000);
      let run;
      try {
        run = await db.automationRun.create({ data: { automationId: a.id, subjectKey: ev.subjectKey, customerId, email: ev.email?.toLowerCase() ?? null, status: "scheduled", runAt, detail: (ev.context ?? {}) as Prisma.InputJsonValue } });
      } catch (err) {
        if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") continue; // already ran for this subject
        throw err;
      }
      started++;
      if (a.delayMinutes === 0) await executeRun(run.id);
      // Without a job queue (Vercel-only beta) the automation sweep picks the run up once it is due.
      else if (queueAvailable()) await getQueue(QUEUES.maintenance).add("automation-run", { runId: run.id }, { delay: a.delayMinutes * 60_000, jobId: `automation_${run.id}`, removeOnComplete: 1000 }).catch((err) => logger.warn("crm.automation_queue_failed", { runId: run.id, err: String(err) }));
    }
    return started;
  } catch (err) {
    logger.error("crm.automation_emit_failed", { trigger, err: String(err) });
    return 0;
  }
}

const absolute = (u: string) => (u.startsWith("/") ? `${BRAND.siteUrl.replace(/\/$/, "")}${u}` : u);

/** Evaluates the conditions at run time (they may have changed during the delay) and performs the actions. */
export async function executeRun(runId: string) {
  const claimed = await db.automationRun.updateMany({ where: { id: runId, status: "scheduled" }, data: { status: "running" } });
  if (!claimed.count) return "skipped";
  const run = await db.automationRun.findUniqueOrThrow({ where: { id: runId }, include: { automation: true } });
  const a = run.automation;
  const finish = (status: string, detail: Record<string, unknown>) =>
    db.automationRun.update({ where: { id: runId }, data: { status, detail: { ...((run.detail as object) ?? {}), ...detail } as Prisma.InputJsonValue } });
  try {
    if (!a.enabled) return (await finish("skipped", { reason: "automation disabled" }), "skipped");
    const rules = rulesSchema.parse(a.conditions);
    if (!(await matchesConditions(rules, run.customerId))) return (await finish("skipped", { reason: "conditions not met" }), "skipped");
    const actions = z.array(actionSchema).parse(a.actions);
    const customer = run.customerId ? await db.customer.findUnique({ where: { id: run.customerId }, select: { id: true, email: true, firstName: true, locale: true, acceptsMarketing: true, tags: true, deletedAt: true } }) : null;
    const email = customer?.email ?? run.email;
    const done: string[] = [];
    for (const act of actions) {
      switch (act.type) {
        case "send_email": {
          if (!email || customer?.deletedAt) { done.push("send_email:no_address"); break; }
          if (act.marketing && !customer?.acceptsMarketing) { done.push("send_email:no_consent"); break; }
          await queueEmail({
            to: email, template: "automationMessage", dedupeKey: `automation:${runId}:${done.length}`,
            data: { subject: personalise(act.subject, customer?.firstName), heading: personalise(act.heading, customer?.firstName), body: personalise(act.body, customer?.firstName), name: customer?.firstName ?? null, cta: act.ctaLabel && act.ctaUrl ? { label: act.ctaLabel, url: absolute(act.ctaUrl) } : null, unsubscribeUrl: act.marketing ? `${BRAND.siteUrl.replace(/\/$/, "")}/${customer?.locale ?? "en"}/unsubscribe?t=${unsubscribeToken(email)}` : null },
          });
          done.push("send_email");
          break;
        }
        case "add_tag":
          if (customer && !customer.tags.includes(act.tag)) await db.customer.update({ where: { id: customer.id }, data: { tags: [...customer.tags, act.tag].sort() } });
          done.push(customer ? "add_tag" : "add_tag:no_client");
          break;
        case "create_ticket": {
          const { createTicket } = await import("./tickets");
          const ctx = Object.entries((run.detail as Record<string, unknown>) ?? {}).map(([k, v]) => `${k}: ${v}`).join("\n");
          await createTicket({ channel: "automation", subject: act.subject, body: `Opened by the automation “${a.name}”.\n${ctx}`.trim(), email, name: customer?.firstName ?? null, priority: act.priority, orderNumber: typeof (run.detail as Record<string, unknown>)?.order === "string" ? String((run.detail as Record<string, unknown>).order) : null });
          done.push("create_ticket");
          break;
        }
        case "add_to_segment": {
          const { addToStaticSegment } = await import("./segments");
          done.push(customer && (await addToStaticSegment(act.segmentId, customer.id)) ? "add_to_segment" : "add_to_segment:skipped");
          break;
        }
      }
    }
    await finish("done", { actions: done });
    await audit({ actorId: null, action: "automation.ran", entity: "automation", entityId: a.id, diff: { run: runId, subject: run.subjectKey, actions: done } });
    return "done";
  } catch (err) {
    logger.error("crm.automation_failed", { runId, err: String(err) });
    await finish("failed", { error: String(err).slice(0, 300) });
    return "failed";
  }
}

/**
 * Worker safety net: runs whose delayed job was lost (Redis flushed, worker down) still happen.
 * Without a job queue (Vercel-only beta) this sweep is how delayed runs happen, so there is no grace period.
 */
export async function runDueAutomations(now = new Date()) {
  const grace = queueAvailable() ? 5 * 60_000 : 0;
  const due = await db.automationRun.findMany({ where: { status: "scheduled", runAt: { lte: new Date(now.getTime() - grace) } }, select: { id: true }, take: 200 });
  for (const r of due) await executeRun(r.id);
  return due.length;
}

/* ── Admin ─────────────────────────────────────────────────────────── */

export async function listAutomations() {
  const rows = await db.automation.findMany({ orderBy: { createdAt: "asc" }, include: { _count: { select: { runs: true } } } });
  return rows.map((a) => ({ ...a, conditionsSummary: describeRules(rulesSchema.catch(EMPTY_RULES).parse(a.conditions)) }));
}

export async function getAutomation(id: string) {
  const a = await db.automation.findUniqueOrThrow({ where: { id } });
  const runs = await db.automationRun.findMany({ where: { automationId: id }, orderBy: { createdAt: "desc" }, take: 50 });
  return { ...a, conditions: rulesSchema.catch(EMPTY_RULES).parse(a.conditions), actions: z.array(actionSchema).catch([]).parse(a.actions), runs };
}

export async function saveAutomation(id: string | null, input: AutomationInput, actor: Actor) {
  return db.$transaction(async (tx) => {
    const data = { name: input.name, trigger: input.trigger, conditions: input.conditions as unknown as Prisma.InputJsonValue, actions: input.actions as unknown as Prisma.InputJsonValue, delayMinutes: input.delayMinutes, enabled: input.enabled };
    const a = id ? await tx.automation.update({ where: { id }, data }) : await tx.automation.create({ data });
    await audit({ actorId: actor.id, action: id ? "automation.updated" : "automation.created", entity: "automation", entityId: a.id, diff: { name: a.name, trigger: a.trigger, enabled: a.enabled, actions: input.actions.map((x) => x.type), conditions: describeRules(input.conditions) }, ip: actor.ip }, tx);
    return a;
  });
}

export async function deleteAutomation(id: string, actor: Actor) {
  await db.$transaction(async (tx) => {
    const a = await tx.automation.delete({ where: { id } });
    await audit({ actorId: actor.id, action: "automation.deleted", entity: "automation", entityId: id, diff: { name: a.name }, ip: actor.ip }, tx);
  });
}
