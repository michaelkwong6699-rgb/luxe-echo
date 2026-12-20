import type { NextRequest } from "next/server";
import { clientIp, fail, handleError, ok, parseJson } from "@/lib/http/api";
import { rateLimit } from "@/lib/security/rate-limit";
import { contactSchema, createTicket, ticketRef } from "@/modules/crm/tickets";
import { requireHuman } from "@/lib/security/turnstile";

/** The Client Care form: opens a ticket (channel "form") and acknowledges it by email. */
export async function POST(req: NextRequest) {
  const bot = await requireHuman(req);
  if (bot) return bot;
  const ip = clientIp(req);
  if (!(await rateLimit(`contact:${ip ?? "unknown"}`, 5, 3600))) return fail(429, "rate_limited", "Too many messages. Please try again later or write to care@luxeecho.com.");
  const parsed = await parseJson(req, contactSchema);
  if ("error" in parsed) return parsed.error;
  try {
    const t = await createTicket({ channel: "form", subject: parsed.data.subject, body: parsed.data.message, email: parsed.data.email, name: parsed.data.name, orderNumber: parsed.data.orderNumber, locale: parsed.data.locale });
    return ok({ ref: ticketRef(t.number) }, { status: 201 });
  } catch (err) {
    return handleError(err, "client_care.contact");
  }
}
