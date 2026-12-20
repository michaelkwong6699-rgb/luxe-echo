import { db } from "@/lib/db";
import { BRAND } from "@/lib/brand";
import { getRedis } from "@/lib/redis";
import { logger } from "@/lib/logger";
import { queueEmail } from "../email/service";

/**
 * Payment failure-rate alert (DESIGN.md §10). Every 15 minutes the worker looks at the last hour's payment
 * attempts; when at least PAYMENT_ALERT_MIN_ATTEMPTS attempts were made and more than
 * PAYMENT_ALERT_THRESHOLD of them failed, it logs an error (and so reports to Sentry) and emails owners
 * and managers, at most once every two hours.
 */
export const WINDOW_MINUTES = 60;
const COOLDOWN_SECONDS = 2 * 3600;

export function alertConfig(env: Record<string, string | undefined> = process.env) {
  const threshold = Number(env.PAYMENT_ALERT_THRESHOLD ?? 0.25);
  const minAttempts = Number(env.PAYMENT_ALERT_MIN_ATTEMPTS ?? 10);
  return { threshold: threshold > 0 && threshold < 1 ? threshold : 0.25, minAttempts: minAttempts >= 1 ? Math.floor(minAttempts) : 10 };
}

export interface ProviderStats {
  provider: string;
  total: number;
  failed: number;
}

/** Pure decision, tested on its own. Abandoned sessions that are still open do not count. */
export function evaluate(stats: ProviderStats[], cfg = alertConfig()) {
  const total = stats.reduce((a, s) => a + s.total, 0);
  const failed = stats.reduce((a, s) => a + s.failed, 0);
  const rate = total ? failed / total : 0;
  return { total, failed, rate, alert: total >= cfg.minAttempts && rate > cfg.threshold };
}

export async function checkPaymentHealth(now = new Date()) {
  const since = new Date(now.getTime() - WINDOW_MINUTES * 60_000);
  const rows = await db.payment.groupBy({
    by: ["provider", "status"],
    where: { createdAt: { gte: since }, status: { in: ["authorized", "captured", "failed", "refunded", "disputed"] }, provider: { not: "test" } },
    _count: { _all: true },
  });
  const by = new Map<string, ProviderStats>();
  for (const r of rows) {
    const s = by.get(r.provider) ?? { provider: r.provider, total: 0, failed: 0 };
    s.total += r._count._all;
    if (r.status === "failed") s.failed += r._count._all;
    by.set(r.provider, s);
  }
  const stats = [...by.values()];
  const result = evaluate(stats);
  if (!result.alert) return { ...result, notified: false };

  const byProvider = stats.map((s) => `${s.provider} ${s.failed}/${s.total}`).join(", ");
  const ratePct = Math.round(result.rate * 100);
  logger.error("payments.failure_rate_high", { failed: result.failed, total: result.total, ratePct, byProvider });
  const fresh = await getRedis().set("alert:payments:failure-rate", now.toISOString(), "EX", COOLDOWN_SECONDS, "NX").catch(() => "OK");
  if (fresh !== "OK") return { ...result, notified: false };
  const leads = await db.staffUser.findMany({ where: { active: true, role: { in: ["owner", "manager"] } }, select: { email: true } });
  for (const s of leads) {
    await queueEmail({ to: s.email, template: "paymentAlert", data: { failed: result.failed, total: result.total, ratePct, windowMinutes: WINDOW_MINUTES, byProvider, url: `${BRAND.siteUrl.replace(/\/$/, "")}/admin/orders` }, dedupeKey: `payment-alert:${s.email}:${now.toISOString().slice(0, 13)}` });
  }
  return { ...result, notified: true };
}
