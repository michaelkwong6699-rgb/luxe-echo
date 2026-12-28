import { NextResponse, type NextRequest } from "next/server";
import { logger } from "@/lib/logger";
import { redisConfigured } from "@/lib/redis";
import { cronAuthorized } from "@/lib/security/cron";
import { CRON_GROUPS, SCHEDULED_TASKS } from "@/modules/jobs/maintenance";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/**
 * Runs a group of maintenance tasks (vercel.json crons) where there is no worker: the Vercel-only beta.
 * With Redis configured the worker owns these jobs, so this answers 409 and does nothing.
 * A failing task is logged and the rest still run; the answer is 500 if any failed, so Vercel's cron log shows it.
 */
export async function GET(req: NextRequest, ctx: { params: Promise<{ group: string }> }) {
  if (!cronAuthorized(req.headers.get("authorization"))) return NextResponse.json({ error: { code: "unauthorized" } }, { status: 401 });
  const { group } = await ctx.params;
  const tasks = CRON_GROUPS[group];
  if (!tasks) return NextResponse.json({ error: { code: "not_found" } }, { status: 404 });
  if (redisConfigured()) return NextResponse.json({ error: { code: "worker_handles", message: "The worker runs scheduled jobs here." } }, { status: 409 });

  const results: Record<string, string> = {};
  let failed = 0;
  for (const name of tasks) {
    try {
      const r = await SCHEDULED_TASKS[name]!();
      results[name] = String(r);
      if (r) logger.info("maintenance.job.done", { name, result: r, via: "cron" });
    } catch (err) {
      failed++;
      results[name] = "failed";
      logger.error("maintenance.job.failed", { name, err: String(err), via: "cron" });
    }
  }
  return NextResponse.json({ data: { group, results } }, { status: failed ? 500 : 200, headers: { "Cache-Control": "no-store" } });
}
