import { getRedis } from "./redis";
import { logger } from "./logger";

/**
 * Read-through Redis cache for JSON-safe values (DESIGN.md §2: TTL 60s, writes invalidate).
 * If Redis is unavailable the loader runs directly — caching must never take the shop down.
 */
export async function cached<T>(key: string, ttlSeconds: number, load: () => Promise<T>): Promise<T> {
  const redis = getRedis();
  try {
    if (redis.status === "wait") await redis.connect();
    const hit = await redis.get(key);
    if (hit) return JSON.parse(hit) as T;
  } catch (err) {
    logger.warn("cache.read_failed", { key, err: String(err) });
    return load();
  }
  const value = await load();
  try {
    await redis.set(key, JSON.stringify(value), "EX", ttlSeconds);
  } catch (err) {
    logger.warn("cache.write_failed", { key, err: String(err) });
  }
  return value;
}

export async function invalidate(...keys: string[]) {
  try {
    if (keys.length) await getRedis().del(...keys);
  } catch (err) {
    logger.warn("cache.invalidate_failed", { keys, err: String(err) });
  }
}

export const CACHE_KEYS = {
  scope: (slug: string) => `catalog:scope:${slug}`,
  product: (slug: string) => `catalog:product:${slug}`,
  rates: "fx:rates:USD",
};
