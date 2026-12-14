import { getRedis } from "@/lib/redis";
import { logger } from "@/lib/logger";

/**
 * Fixed-window rate limit in Redis. Fails open (allows) if Redis is unreachable, and logs it,
 * so an infrastructure fault never locks clients out of checkout or sign-in.
 * RATE_LIMIT_FACTOR multiplies every limit (the local docker stack raises it for automated tests).
 */
const FACTOR = Math.max(1, Number(process.env.RATE_LIMIT_FACTOR ?? 1) || 1);

export async function rateLimit(key: string, limit: number, windowSeconds: number): Promise<boolean> {
  try {
    const redis = getRedis();
    const k = `rl:${key}`;
    const n = await Promise.race([
      redis.multi().incr(k).expire(k, windowSeconds, "NX").exec().then((r) => Number(r?.[0]?.[1] ?? 0)),
      new Promise<number>((_, reject) => setTimeout(() => reject(new Error("redis timeout")), 1_000)),
    ]);
    return n <= limit * FACTOR;
  } catch (err) {
    logger.warn("rate_limit.unavailable", { key: key.split(":")[0], err: String(err) });
    return true;
  }
}
