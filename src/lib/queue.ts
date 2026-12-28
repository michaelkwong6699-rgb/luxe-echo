import { Queue } from "bullmq";
import { getRedis, redisConfigured } from "./redis";

/** Queue names for background jobs (DESIGN.md §7.4). Implemented from M3 onward. */
export const QUEUES = {
  notify: "notify",
  search: "search-reindex",
  maintenance: "maintenance",
} as const;

export type QueueName = (typeof QUEUES)[keyof typeof QUEUES];

const queues = new Map<QueueName, Queue>();

/** Thrown when there is no Redis (the Vercel-only beta). Callers then do the work inline or leave it to a cron sweep. */
export class QueueUnavailableError extends Error {
  constructor() {
    super("No job queue here: REDIS_URL is not set.");
  }
}

export const queueAvailable = () => redisConfigured();

export function getQueue(name: QueueName): Queue {
  if (!redisConfigured()) throw new QueueUnavailableError();
  let q = queues.get(name);
  if (!q) {
    q = new Queue(name, { connection: getRedis() });
    queues.set(name, q);
  }
  return q;
}
