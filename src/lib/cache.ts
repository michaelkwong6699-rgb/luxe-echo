import { getRedis, redisConfigured } from "./redis";
import { logger } from "./logger";

/**
 * Read-through Redis cache for JSON-safe values (DESIGN.md §2: TTL 60s, writes invalidate).
 * If Redis is unavailable the loader runs directly — caching must never take the shop down.
 * Without Redis at all (the Vercel-only beta) there is no cache.
 */
export async function cached<T>(key: string, ttlSeconds: number, load: () => Promise<T>): Promise<T> {
  if (!redisConfigured()) return load();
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
  if (!redisConfigured()) return;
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

/** Drops every cached catalogue entry (product pages, collections, search scopes) after an admin edit. */
export async function invalidateCatalog() {
  if (!redisConfigured()) return;
  try {
    const redis = getRedis();
    let cursor = "0";
    do {
      const [next, keys] = await redis.scan(cursor, "MATCH", "catalog:*", "COUNT", 500);
      cursor = next;
      if (keys.length) await redis.del(...keys);
    } while (cursor !== "0");
  } catch (err) {
    logger.warn("cache.invalidate_failed", { keys: "catalog:*", err: String(err) });
  }
}
