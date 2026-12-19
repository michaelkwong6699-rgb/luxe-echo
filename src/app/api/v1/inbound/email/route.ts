import type { NextRequest } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { fail, handleError, ok } from "@/lib/http/api";
import { receiveEmail } from "@/modules/crm/tickets";

/**
 * Inbound email for care@ (DESIGN.md §8). The mail provider's inbound webhook posts here with
 * Authorization: Bearer INBOUND_EMAIL_SECRET. Accepts a simple shape { from, name?, subject, text }
 * and the Postmark inbound shape (FromFull, Subject, StrippedTextReply / TextBody).
 */
function authorised(req: NextRequest) {
  const secret = process.env.INBOUND_EMAIL_SECRET;
  const got = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  return Boolean(secret) && got.length === secret!.length && timingSafeEqual(Buffer.from(got), Buffer.from(secret!));
}

interface Body { from?: string; name?: string; subject?: string; text?: string; FromFull?: { Email?: string; Name?: string }; Subject?: string; StrippedTextReply?: string; TextBody?: string }

export async function POST(req: NextRequest) {
  if (!authorised(req)) return fail(401, "unauthorized", "Unauthorized.");
  const b = (await req.json().catch(() => null)) as Body | null;
  const fromRaw = b?.FromFull?.Email ?? b?.from ?? "";
  const from = /<([^>]+)>/.exec(fromRaw)?.[1] ?? fromRaw;
  const text = b?.StrippedTextReply || b?.TextBody || b?.text || "";
  if (!/^[^@\s]+@[^@\s]+$/.test(from) || !text.trim()) return fail(422, "validation_failed", "from and text are required.");
  try {
    return ok(await receiveEmail({ from: from.trim(), name: b?.FromFull?.Name ?? b?.name ?? null, subject: (b?.Subject ?? b?.subject ?? "").slice(0, 200), text }));
  } catch (err) {
    return handleError(err, "inbound.email");
  }
}
