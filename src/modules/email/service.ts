import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { getQueue, queueAvailable, QUEUES } from "@/lib/queue";
import { templates, type TemplateName } from "./templates";
import { deliver } from "./transport";

export interface EmailJob<T extends TemplateName = TemplateName> {
  to: string;
  template: T;
  data: Parameters<(typeof templates)[T]>[0];
  /** Prevents duplicates, e.g. `order-confirmation:<orderId>`. */
  dedupeKey?: string;
}

/** Renders and sends one email, recording it in email_logs. A repeated dedupeKey is a no-op. */
export async function sendEmail(job: EmailJob) {
  if (job.dedupeKey && (await db.emailLog.findUnique({ where: { dedupeKey: job.dedupeKey } }))) return { skipped: true };
  const render = templates[job.template] as (d: unknown) => ReturnType<(typeof templates)[TemplateName]>;
  const msg = render(job.data);
  const { providerId, transport } = await deliver(job.to, msg);
  try {
    await db.emailLog.create({ data: { to: job.to, template: job.template, dedupeKey: job.dedupeKey, subject: msg.subject, providerId, status: `sent:${transport}` } });
  } catch (err) {
    if (!(err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002")) throw err;
  }
  return { skipped: false };
}

/** Queues an email for the worker; sends inline if the queue is unavailable so customers are never left without it. */
export async function queueEmail(job: EmailJob) {
  if (!queueAvailable()) return void (await sendEmail(job)); // Vercel-only beta: no queue, send now
  try {
    const add = getQueue(QUEUES.notify).add("email", job, { attempts: 5, backoff: { type: "exponential", delay: 10_000 }, removeOnComplete: 1000, jobId: job.dedupeKey?.replace(/:/g, "_") });
    await Promise.race([add, new Promise((_, reject) => setTimeout(() => reject(new Error("queue timeout")), 2_000))]);
  } catch (err) {
    logger.warn("email.queue_unavailable", { template: job.template, err: String(err) });
    await sendEmail(job);
  }
}
