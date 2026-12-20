import type { NextRequest } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { ok, fail, parseJson, clientIp, handleError } from "@/lib/http/api";
import { requireHuman } from "@/lib/security/turnstile";

const schema = z.object({ email: z.email().max(254).transform((e) => e.toLowerCase()), variantId: z.uuid() });

/** POST /api/v1/restock-alerts — "Notify me when it returns" (DESIGN.md §13.8). Sent by the stock-alert job (M3). */
export async function POST(req: NextRequest) {
  const bot = await requireHuman(req);
  if (bot) return bot;
  const parsed = await parseJson(req, schema);
  if ("error" in parsed) return parsed.error;
  const { email, variantId } = parsed.data;
  try {
    const variant = await db.variant.findUnique({ where: { id: variantId }, select: { sku: true } });
    if (!variant) return fail(404, "not_found", "Item not found.");
    const ip = clientIp(req);
    await db.$transaction([
      db.consent.create({ data: { email, type: `restock:${variant.sku}`, granted: true, ip } }),
      db.auditLog.create({ data: { action: "restock_alert.requested", entity: "variant", entityId: variantId, diff: { email }, ip } }),
    ]);
    return ok({ status: "subscribed" }, { status: 201 });
  } catch (err) {
    return handleError(err, "restock_alert");
  }
}
