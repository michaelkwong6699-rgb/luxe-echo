import { Queue } from "bullmq";
import { getRedis } from "./redis";

/** Queue names for background jobs (DESIGN.md §7.4). Implemented from M3 onward. */
export const QUEUES = {
  notify: "notify",
  search: "search-reindex",
  maintenance: "maintenance",
} as const;

export type QueueName = (typeof QUEUES)[keyof typeof QUEUES];

const queues = new Map<QueueName, Queue>();

export function getQueue(name: QueueName): Queue {
  let q = queues.get(name);
  if (!q) {
    q = new Queue(name, { connection: getRedis() });
    queues.set(name, q);
  }
  return q;
}
