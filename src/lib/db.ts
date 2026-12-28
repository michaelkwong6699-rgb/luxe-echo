import { PrismaClient } from "@prisma/client";

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

/**
 * On Vercel every function instance keeps its own connection pool, and many instances may run at once,
 * so each gets a small pool (DB_POOL_SIZE, default 3) unless DATABASE_URL sets connection_limit itself,
 * and a Neon pooled address gets pgbouncer=true.
 * Elsewhere (worker, compose, scripts) Prisma's default applies.
 */
export function databaseUrl(env: Record<string, string | undefined> = process.env): string | undefined {
  const url = env.DATABASE_URL;
  if (!url || !env.VERCEL) return undefined;
  try {
    const u = new URL(url);
    if (!u.searchParams.has("connection_limit")) u.searchParams.set("connection_limit", env.DB_POOL_SIZE || "3");
    if (!u.searchParams.has("pool_timeout")) u.searchParams.set("pool_timeout", "15");
    // Neon's pooled address goes through PgBouncer (transaction mode), where Prisma must not use prepared statements.
    if (u.hostname.includes("-pooler.") && !u.searchParams.has("pgbouncer")) u.searchParams.set("pgbouncer", "true");
    return u.toString();
  } catch {
    return undefined;
  }
}

const datasourceUrl = databaseUrl();

export const db =
  globalForPrisma.prisma ??
  new PrismaClient({ log: process.env.NODE_ENV === "development" ? ["warn", "error"] : ["error"], ...(datasourceUrl && { datasourceUrl }) });

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = db;
