/**
 * Background worker (DESIGN.md §2, §7.4): same image as web, different command.
 * M1 boots, connects to Redis and registers the queues; job handlers land in M3–M5.
 */
import { Worker, type Job } from "bullmq";
import { getRedis } from "./lib/redis";
import { QUEUES } from "./lib/queue";
import { logger } from "./lib/logger";
import { reindexProducts } from "./modules/search/service";

const handlers: Record<string, (job: Job) => Promise<void>> = {
  async [QUEUES.notify](job) {
    logger.info("notify.job.skipped", { jobId: job.id, name: job.name, reason: "handler arrives in M3" });
  },
  async [QUEUES.search](job) {
    const count = await reindexProducts();
    logger.info("search.job.done", { jobId: job.id, count });
  },
  async [QUEUES.maintenance](job) {
    logger.info("maintenance.job.skipped", { jobId: job.id, name: job.name, reason: "handlers arrive in M5" });
  },
};

async function main() {
  const connection = getRedis();
  await connection.connect();
  const workers = Object.entries(handlers).map(
    ([name, fn]) => new Worker(name, fn, { connection, concurrency: 4 }),
  );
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
