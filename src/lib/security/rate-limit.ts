import { db } from "@/lib/db";
import { getRedis, redisConfigured } from "@/lib/redis";
import { logger } from "@/lib/logger";

/**
 * Fixed-window rate limit, in Redis or, where there is no Redis (the Vercel-only beta), in Postgres.
 * Fails open (allows) if the store is unreachable, and logs it, so an infrastructure fault never locks
 * clients out of checkout or sign-in.
 * RATE_LIMIT_FACTOR multiplies every limit (the local docker stack raises it for automated tests).
 */
const FACTOR = Math.max(1, Number(process.env.RATE_LIMIT_FACTOR ?? 1) || 1);

const timeout = (ms: number, what: string) => new Promise<never>((_, reject) => setTimeout(() => reject(new Error(`${what} timeout`)), ms));

/** Counts one hit on `key` and returns the count in the current window. */
async function hit(key: string, windowSeconds: number): Promise<number> {
  if (!redisConfigured()) {
    // One statement: a row whose window has ended starts again at 1.
    const rows = await Promise.race([
      db.$queryRaw<{ count: number }[]>`
        INSERT INTO rate_limits (key, count, window_end) VALUES (${key}, 1, now() + make_interval(secs => ${windowSeconds}))
        ON CONFLICT (key) DO UPDATE SET
          count = CASE WHEN rate_limits.window_end <= now() THEN 1 ELSE rate_limits.count + 1 END,
          window_end = CASE WHEN rate_limits.window_end <= now() THEN EXCLUDED.window_end ELSE rate_limits.window_end END
        RETURNING count`,
      timeout(2_000, "database"),
    ]);
    return Number(rows[0]?.count ?? 0);
  }
  const redis = getRedis();
  return Promise.race([
    redis.multi().incr(key).expire(key, windowSeconds, "NX").exec().then((r) => Number(r?.[0]?.[1] ?? 0)),
    timeout(1_000, "redis"),
  ]);
}

export async function rateLimit(key: string, limit: number, windowSeconds: number): Promise<boolean> {
  try {
    return (await hit(`rl:${key}`, windowSeconds)) <= limit * FACTOR;
  } catch (err) {
    logger.warn("rate_limit.unavailable", { key: key.split(":")[0], err: String(err) });
    return true;
  }
}

/**
 * True the first time it is called for `key` within `seconds`, false after that (alert cooldowns).
 * Fails open (true) if the store is unreachable, so an alert is never lost.
 */
export async function firstInWindow(key: string, seconds: number): Promise<boolean> {
  try {
    return (await hit(`once:${key}`, seconds)) === 1;
  } catch (err) {
    logger.warn("cooldown.unavailable", { key, err: String(err) });
    return true;
  }
}

/** Deletes Postgres counters whose window ended over a day ago (daily maintenance; no-op with Redis). */
export async function sweepRateLimits(): Promise<number> {
  if (redisConfigured()) return 0;
  const { count } = await db.rateLimit.deleteMany({ where: { windowEnd: { lt: new Date(Date.now() - 86_400_000) } } });
  return count;
}
