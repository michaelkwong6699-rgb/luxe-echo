import type { NextRequest } from "next/server";
import { z } from "zod";
import { clientIp, fail, ok, parseJson } from "@/lib/http/api";
import { rateLimit } from "@/lib/security/rate-limit";
import { addClientMessage, getTicketForClient } from "@/modules/crm/tickets";

type Ctx = { params: Promise<{ number: string }> };

export async function GET(req: NextRequest, { params }: Ctx) {
  const t = await getTicketForClient(Number((await params).number) || 0, req.nextUrl.searchParams.get("key"));
  return t ? ok(t) : fail(404, "not_found", "Conversation not found.");
}

/** The client answers in the conversation from the link in their email. */
export async function POST(req: NextRequest, { params }: Ctx) {
  if (!(await rateLimit(`ticket-reply:${clientIp(req) ?? "unknown"}`, 20, 3600))) return fail(429, "rate_limited", "Too many messages. Please try again later.");
  const parsed = await parseJson(req, z.object({ key: z.string(), message: z.string().trim().min(1).max(5000) }));
  if ("error" in parsed) return parsed.error;
  const t = await getTicketForClient(Number((await params).number) || 0, parsed.data.key);
  if (!t) return fail(404, "not_found", "Conversation not found.");
  if (t.status === "closed") return fail(409, "closed", "This conversation is closed. Please start a new one.");
  await addClientMessage(t.id, parsed.data.message);
  return ok(await getTicketForClient(Number((await params).number), parsed.data.key), { status: 201 });
}
