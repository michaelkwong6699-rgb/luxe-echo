import { Redis } from "ioredis";

let client: Redis | undefined;

/** Lazily-created shared Redis connection. */
export function getRedis(): Redis {
  client ??= new Redis(process.env.REDIS_URL ?? "redis://localhost:6379", {
    maxRetriesPerRequest: null, // required by BullMQ
    lazyConnect: true,
  });
  return client;
}
