import { Prisma } from "@prisma/client";
import type { NextRequest, NextResponse } from "next/server";
import { fail, handleError } from "@/lib/http/api";
import { AdminError } from "@/lib/http/admin-error";
import type { Area } from "@/lib/rbac";
import { adminGuard, type AdminCtx } from "./guard";

export interface AdminRouteCtx<P> extends AdminCtx {
  actor: { id: string; ip: string | null };
  params: P;
}

/**
 * Wraps an /api/v1/admin route handler: runs the guard (session, IP allowlist, origin, role) and turns
 * expected refusals into 4xx answers. Each handler validates its own input with Zod and audits its writes.
 */
export function adminRoute<P = Record<string, never>>(area: Area | Area[], handler: (req: NextRequest, ctx: AdminRouteCtx<P>) => Promise<NextResponse | Response>) {
  return async (req: NextRequest, route: { params: Promise<P> }) => {
    const g = await adminGuard(req, area);
    if ("response" in g) return g.response;
    try {
      return await handler(req, { ...g, actor: { id: g.staff.id, ip: g.ip }, params: await route.params });
    } catch (err) {
      return adminError(err, `admin.${req.nextUrl.pathname}`);
    }
  };
}

export function adminError(err: unknown, context: string) {
  if (err instanceof AdminError) return fail(err.status, err.code, err.message);
  if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2025") return fail(404, "not_found", "Not found.");
  return handleError(err, context);
}
