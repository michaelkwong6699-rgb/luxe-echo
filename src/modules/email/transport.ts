import { BRAND } from "@/lib/brand";
import { logger } from "@/lib/logger";
import type { Rendered } from "./templates";

/**
 * Outbound email. Resend in staging/production (RESEND_API_KEY); Mailpit locally (MAILPIT_URL);
 * otherwise the message is only logged, so development never sends real mail by accident.
 */
export async function deliver(to: string, msg: Rendered): Promise<{ providerId: string | null; transport: string }> {
  const from = process.env.RESEND_FROM ?? `${BRAND.emailFromName} <${BRAND.emailFrom}>`;
  if (process.env.RESEND_API_KEY) {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from, to: [to], subject: msg.subject, html: msg.html, text: msg.text,
        ...(msg.headers && { headers: msg.headers }),
        ...(msg.attachments && { attachments: msg.attachments.map((a) => ({ filename: a.filename, content: a.content, content_type: a.contentType })) }),
      }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) throw new Error(`resend ${res.status}`);
    const body = (await res.json()) as { id?: string };
    return { providerId: body.id ?? null, transport: "resend" };
  }
  if (process.env.MAILPIT_URL) {
    const res = await fetch(`${process.env.MAILPIT_URL}/api/v1/send`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        From: { Email: BRAND.emailFrom, Name: BRAND.emailFromName }, To: [{ Email: to }], Subject: msg.subject, HTML: msg.html, Text: msg.text,
        ...(msg.headers && { Headers: msg.headers }),
        ...(msg.attachments && { Attachments: msg.attachments.map((a) => ({ Filename: a.filename, ContentType: a.contentType, Content: a.content })) }),
      }),
      signal: AbortSignal.timeout(5_000),
    });
    if (!res.ok) throw new Error(`mailpit ${res.status}`);
    const body = (await res.json()) as { ID?: string };
    return { providerId: body.ID ?? null, transport: "mailpit" };
  }
  logger.info("email.logged", { to: to.replace(/(.).+(@.+)/, "$1***$2"), subject: msg.subject });
  return { providerId: null, transport: "log" };
}
