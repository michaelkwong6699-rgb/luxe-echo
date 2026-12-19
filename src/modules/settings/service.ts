import type { Prisma } from "@prisma/client";
import type { ZodType } from "zod";
import { db } from "@/lib/db";
import { logger } from "@/lib/logger";

/**
 * Settings edited in the admin, stored in `settings` (one JSON value per key). Reads go through a short
 * in-process cache so checkout does not hit the database for every request; saving clears it in this
 * process, and other processes pick the change up within CACHE_MS.
 */
const CACHE_MS = 10_000;
const cache = new Map<string, { at: number; value: unknown }>();

export const SETTING_KEYS = { payments: "payments", security: "admin.security" } as const;

export async function readSetting<T>(key: string, schema: ZodType<T>): Promise<T | null> {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.value as T | null;
  let value: T | null = null;
  try {
    const row = await db.setting.findUnique({ where: { key } });
    if (row) {
      const parsed = schema.safeParse(row.value);
      if (parsed.success) value = parsed.data;
      else logger.error("settings.invalid", { key, issues: parsed.error.issues.length });
    }
  } catch (err) {
    // The database being briefly unreachable must not change behaviour: keep the last known value.
    logger.warn("settings.read_failed", { key, err: String(err) });
    return (hit?.value as T | null) ?? null;
  }
  cache.set(key, { at: Date.now(), value });
  return value;
}

export async function writeSetting(tx: Prisma.TransactionClient, key: string, value: Prisma.InputJsonValue) {
  await tx.setting.upsert({ where: { key }, create: { key, value }, update: { value } });
  cache.delete(key);
}

export const clearSettingsCache = () => cache.clear();
