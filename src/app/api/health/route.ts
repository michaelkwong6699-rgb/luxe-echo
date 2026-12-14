import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getRedis } from "@/lib/redis";

export const dynamic = "force-dynamic";

/** Liveness + dependency check (DESIGN.md §10). */
export async function GET() {
  const checks: Record<string, "ok" | "down"> = {};
  try {
    await db.$queryRaw`SELECT 1`;
    checks.database = "ok";
  } catch {
    checks.database = "down";
  }
  try {
    const redis = getRedis();
    if (redis.status === "wait") await redis.connect();
    await redis.ping();
    checks.redis = "ok";
  } catch {
    checks.redis = "down";
  }
  const healthy = Object.values(checks).every((v) => v === "ok");
  return NextResponse.json(
    { data: { status: healthy ? "ok" : "degraded", checks, time: new Date().toISOString() } },
    { status: healthy ? 200 : 503, headers: { "Cache-Control": "no-store" } },
  );
}
