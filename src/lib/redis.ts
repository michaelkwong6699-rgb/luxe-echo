import { Redis } from "ioredis";

let client: Redis | undefined;

/**
 * Whether this deployment has Redis. On Vercel it has one only when REDIS_URL is set: the Vercel-only beta
 * runs without it (cache off, rate limits in Postgres, background jobs on Vercel Cron; DECISIONS.md,
 * "Vercel-only beta"). Everywhere else REDIS_URL defaults to localhost, as before.
 */
export function redisConfigured(env: Record<string, string | undefined> = process.env): boolean {
  return Boolean(env.REDIS_URL) || !env.VERCEL;
}

/** Lazily-created shared Redis connection. Callers check redisConfigured() first where Redis is optional. */
export function getRedis(): Redis {
  client ??= new Redis(process.env.REDIS_URL ?? "redis://localhost:6379", {
    maxRetriesPerRequest: null, // required by BullMQ
    lazyConnect: true,
  });
  return client;
}
