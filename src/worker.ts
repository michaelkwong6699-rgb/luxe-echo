/**
 * Background worker (DESIGN.md §2, §7.4): same image as web, different command.
 * Handles transactional email (M3), unpaid-order expiry (M3) and search reindexing; CRM jobs arrive in M5.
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

assertSafeRuntime();

const handlers: Record<string, (job: Job) => Promise<void>> = {
  async [QUEUES.notify](job) {
    const r = await sendEmail(job.data as EmailJob);
    logger.info("notify.email.done", { jobId: job.id, template: (job.data as EmailJob).template, skipped: r.skipped });
  },
  async [QUEUES.search](job) {
    const count = await reindexProducts();
    logger.info("search.job.done", { jobId: job.id, count });
  },
  async [QUEUES.maintenance](job) {
    if (job.name === "expire-unpaid-orders") {
      const cancelled = await expireUnpaidOrders();
      if (cancelled) logger.info("orders.expired", { cancelled });
      return;
    }
    logger.info("maintenance.job.skipped", { jobId: job.id, name: job.name, reason: "handlers arrive in M5" });
  },
};

async function main() {
  const connection = getRedis();
  await connection.connect();
  const workers = Object.entries(handlers).map(
    ([name, fn]) => new Worker(name, fn, { connection, concurrency: 4 }),
  );
  // Release stock held by unpaid orders whose 45-minute reservation has lapsed.
  await getQueue(QUEUES.maintenance).upsertJobScheduler("expire-unpaid-orders", { every: 5 * 60_000 }, { name: "expire-unpaid-orders" });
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
