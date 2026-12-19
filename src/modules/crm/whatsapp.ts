import { createHmac, timingSafeEqual } from "node:crypto";
import { logger } from "@/lib/logger";

/**
 * WhatsApp Business (Meta Cloud API) for Client Care tickets. Configured with WHATSAPP_TOKEN,
 * WHATSAPP_PHONE_NUMBER_ID, WHATSAPP_APP_SECRET (webhook signatures) and WHATSAPP_VERIFY_TOKEN
 * (webhook subscription). Without them, WhatsApp tickets are logged by staff and replies are sent from the app.
 */
const API_VERSION = () => process.env.WHATSAPP_API_VERSION ?? "v21.0";

export const whatsappConfigured = () => Boolean(process.env.WHATSAPP_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID);

/** Free-form text reply. Meta only delivers these within 24 hours of the client's last message. */
export async function sendWhatsApp(phone: string, body: string): Promise<boolean> {
  if (!whatsappConfigured()) return false;
  try {
    const res = await fetch(`https://graph.facebook.com/${API_VERSION()}/${process.env.WHATSAPP_PHONE_NUMBER_ID}/messages`, {
      method: "POST",
      headers: { Authorization: `Bearer ${process.env.WHATSAPP_TOKEN}`, "Content-Type": "application/json" },
      body: JSON.stringify({ messaging_product: "whatsapp", to: phone.replace(/^\+/, ""), type: "text", text: { body: body.slice(0, 4096) } }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) {
      logger.warn("whatsapp.send_failed", { status: res.status });
      return false;
    }
    return true;
  } catch (err) {
    logger.warn("whatsapp.send_failed", { err: String(err) });
    return false;
  }
}

/** X-Hub-Signature-256: sha256=HMAC(app secret, raw body). */
export function verifyWhatsAppSignature(raw: string, header: string | null) {
  const secret = process.env.WHATSAPP_APP_SECRET;
  if (!secret || !header?.startsWith("sha256=")) return false;
  const expected = Buffer.from(createHmac("sha256", secret).update(raw).digest("hex"));
  const got = Buffer.from(header.slice(7));
  return expected.length === got.length && timingSafeEqual(expected, got);
}

interface WebhookBody {
  entry?: { changes?: { value?: { contacts?: { wa_id?: string; profile?: { name?: string } }[]; messages?: { from?: string; type?: string; text?: { body?: string } }[] } }[] }[];
}

/** Text messages in a Cloud API webhook payload; other message types are noted, not imported. */
export function parseWhatsAppWebhook(body: WebhookBody) {
  const out: { phone: string; name: string | null; text: string }[] = [];
  for (const e of body.entry ?? []) {
    for (const c of e.changes ?? []) {
      const names = new Map((c.value?.contacts ?? []).map((x) => [x.wa_id, x.profile?.name ?? null]));
      for (const m of c.value?.messages ?? []) {
        if (!m.from) continue;
        const text = m.type === "text" ? (m.text?.body ?? "") : `[${m.type ?? "unknown"} message: open WhatsApp to view]`;
        out.push({ phone: `+${m.from}`, name: names.get(m.from) ?? null, text: text.slice(0, 10_000) });
      }
    }
  }
  return out;
}
