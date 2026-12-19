import type { NextRequest } from "next/server";
import { fail, handleError, ok } from "@/lib/http/api";
import { receiveWhatsApp } from "@/modules/crm/tickets";
import { parseWhatsAppWebhook, verifyWhatsAppSignature } from "@/modules/crm/whatsapp";

/** Meta webhook subscription check: echo hub.challenge when the verify token matches. */
export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const token = process.env.WHATSAPP_VERIFY_TOKEN;
  if (token && sp.get("hub.mode") === "subscribe" && sp.get("hub.verify_token") === token) return new Response(sp.get("hub.challenge") ?? "", { status: 200 });
  return fail(403, "forbidden", "Forbidden.");
}

/** Incoming WhatsApp messages become (or join) Client Care tickets. Signed by Meta with the app secret. */
export async function POST(req: NextRequest) {
  const raw = await req.text();
  if (!verifyWhatsAppSignature(raw, req.headers.get("x-hub-signature-256"))) return fail(401, "unauthorized", "Invalid signature.");
  try {
    const messages = parseWhatsAppWebhook(JSON.parse(raw));
    for (const m of messages) await receiveWhatsApp(m);
    return ok({ received: messages.length });
  } catch (err) {
    return handleError(err, "inbound.whatsapp");
  }
}
