/**
 * Background worker (DESIGN.md §2, §7.4): same image as web, different command.
 * Handles transactional and campaign email, unpaid-order expiry, search reindexing and the CRM jobs (M5).
 */
import { Worker, type Job } from "bullmq";
import { getRedis } from "./lib/redis";
import { QUEUES } from "./lib/queue";
import { logger } from "./lib/logger";
import { reindexProducts } from "./modules/search/service";
import { sendEmail, type EmailJob } from "./modules/email/service";
import { expireUnpaidOrders } from "./modules/orders/service";
import { getQueue } from "./lib/queue";
import { assertSafeRuntime } from "./lib/release-guard";
import { dispatchDueCampaigns, markRecipientFailed, sendCampaignEmail } from "./modules/crm/campaigns";
import { abandonedBags, aftercareReminders, reviewRequests } from "./modules/crm/lifecycle";
import { recalcRfm } from "./modules/crm/rfm";
import { recalcDynamicSegments } from "./modules/crm/segments";
import { escalateOverdueTickets } from "./modules/crm/tickets";
import { sendAppointmentReminders } from "./modules/crm/appointments";
import { executeRun, runDueAutomations } from "./modules/crm/automations";
import { applyRetention } from "./modules/customers/privacy";
import { checkPaymentHealth } from "./modules/payments/health";

assertSafeRuntime();

/** Maintenance jobs by name; each returns a count worth logging (0 is silent). */
const MAINTENANCE: Record<string, (job: Job) => Promise<number | string>> = {
  "expire-unpaid-orders": () => expireUnpaidOrders(),
  "campaign-dispatch": () => dispatchDueCampaigns(),
  "abandoned-bag": () => abandonedBags(),
  "appointment-reminders": () => sendAppointmentReminders(),
  "ticket-escalation": () => escalateOverdueTickets(),
  "automation-sweep": () => runDueAutomations(),
  "automation-run": (job) => executeRun((job.data as { runId: string }).runId),
  async "payment-health"() {
    const r = await checkPaymentHealth();
    return `payments ${r.failed}/${r.total} failed${r.alert ? " (alert)" : ""}`;
  },
  async "crm-daily"() {
    const changed = await recalcRfm();
    const segments = await recalcDynamicSegments();
    const reviews = await reviewRequests();
    const aftercare = await aftercareReminders();
    const retained = await applyRetention();
    return `rfm ${changed}, segments ${segments}, review requests ${reviews}, aftercare ${aftercare}, tickets past retention ${retained}`;
  },
};

/** Recurring jobs (DESIGN.md §7.4). upsertJobScheduler is idempotent, so restarts do not duplicate them. */
const SCHEDULES: [string, { every: number } | { pattern: string; tz: string }][] = [
  ["expire-unpaid-orders", { every: 5 * 60_000 }],
  ["campaign-dispatch", { every: 60_000 }],
  ["abandoned-bag", { every: 15 * 60_000 }],
  ["appointment-reminders", { every: 15 * 60_000 }],
  ["ticket-escalation", { every: 5 * 60_000 }],
  ["automation-sweep", { every: 5 * 60_000 }],
  ["payment-health", { every: 15 * 60_000 }],
  ["crm-daily", { pattern: "0 3 * * *", tz: "UTC" }],
];

const handlers: Record<string, (job: Job) => Promise<void>> = {
  async [QUEUES.notify](job) {
    if (job.name === "campaign-email") {
      const r = await sendCampaignEmail((job.data as { recipientId: string }).recipientId);
      logger.info("notify.campaign.done", { jobId: job.id, result: r });
      return;
    }
    const r = await sendEmail(job.data as EmailJob);
    logger.info("notify.email.done", { jobId: job.id, template: (job.data as EmailJob).template, skipped: r.skipped });
  },
  async [QUEUES.search](job) {
    const count = await reindexProducts();
    logger.info("search.job.done", { jobId: job.id, count });
  },
  async [QUEUES.maintenance](job) {
    const task = MAINTENANCE[job.name];
    if (!task) return logger.warn("maintenance.job.unknown", { jobId: job.id, name: job.name });
    const result = await task(job);
    if (result) logger.info("maintenance.job.done", { name: job.name, result });
  },
};

async function main() {
  const connection = getRedis();
  await connection.connect();
  const workers = Object.entries(handlers).map(
    ([name, fn]) => new Worker(name, fn, { connection, concurrency: 4 }),
  );
  // A campaign email that has used all its attempts is recorded as failed on its recipient row.
  workers.find((w) => w.name === QUEUES.notify)?.on("failed", (job) => {
    if (job?.name === "campaign-email" && job.attemptsMade >= (job.opts.attempts ?? 1)) void markRecipientFailed((job.data as { recipientId: string }).recipientId);
  });
  for (const [name, repeat] of SCHEDULES) await getQueue(QUEUES.maintenance).upsertJobScheduler(name, repeat, { name });
  logger.info("worker.started", { queues: Object.keys(handlers) });

  const shutdown = async (signal: string) => {
    logger.info("worker.stopping", { signal });
    await Promise.all(workers.map((w) => w.close()));
    await connection.quit();
    process.exit(0);
  };
  process.on("SIGTERM", () => void shutdown("SIGTERM"));
  process.on("SIGINT", () => void shutdown("SIGINT"));
}

main().catch((err) => {
  logger.error("worker.crashed", { err: String(err) });
  process.exit(1);
});
