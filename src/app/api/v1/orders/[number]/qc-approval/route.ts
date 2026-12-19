import type { NextRequest } from "next/server";
import { z } from "zod";
import { fail, ok, parseJson } from "@/lib/http/api";
import { AdminError } from "@/lib/http/admin-error";
import { rateLimit } from "@/lib/security/rate-limit";
import { verifyOrderAccess } from "@/modules/orders/access";
import { approveQcPhotos } from "@/modules/orders/admin";
import { clientIpFrom } from "@/modules/staff/ip";

/** The client approves the inspection photographs of their piece, from the signed order link. */
export async function POST(req: NextRequest, { params }: { params: Promise<{ number: string }> }) {
  const { number } = await params;
  const parsed = await parseJson(req, z.object({ key: z.string().min(10).max(64) }));
  if ("error" in parsed) return parsed.error;
  const ip = clientIpFrom(req.headers);
  if (!(await rateLimit(`qc-approve:${ip ?? "?"}`, 20, 900))) return fail(429, "rate_limited", "Too many attempts. Please wait a moment.");
  if (!verifyOrderAccess(number, parsed.data.key)) return fail(404, "not_found", "Order not found.");
  try {
    return ok(await approveQcPhotos(number, ip));
  } catch (err) {
    if (err instanceof AdminError) return fail(err.status, err.code, err.message);
    throw err;
  }
}
