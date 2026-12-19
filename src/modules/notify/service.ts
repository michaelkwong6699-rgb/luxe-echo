import { db } from "@/lib/db";
import { BRAND } from "@/lib/brand";
import { newToken, sha256 } from "../auth/crypto";
import { queueEmail } from "../email/service";
import type { NewsletterInput } from "./schema";

/**
 * Newsletter double opt-in (DESIGN.md §7.1): record a pending consent and email a one-time confirmation link.
 * Only the confirmation creates the granted consent.
 */
export async function requestNewsletterSubscription(input: NewsletterInput, meta: { ip?: string; requestId?: string }) {
  const token = newToken();
  await db.$transaction([
    db.consent.create({ data: { email: input.email, type: "newsletter.pending", granted: false, ip: meta.ip } }),
    db.authToken.create({ data: { email: input.email, purpose: "newsletter_confirm", tokenHash: sha256(token), data: { locale: input.locale }, expiresAt: new Date(Date.now() + 7 * 86_400_000) } }),
    db.auditLog.create({
      data: { action: "newsletter.requested", entity: "consent", entityId: input.email, diff: { locale: input.locale }, ip: meta.ip, requestId: meta.requestId },
    }),
  ]);
  await queueEmail({ to: input.email, template: "newsletterConfirm", data: { url: `${BRAND.siteUrl}/api/v1/newsletter/confirm?token=${token}` } });
}

export async function confirmNewsletter(token: string, ip?: string) {
  const row = await db.authToken.findUnique({ where: { tokenHash: sha256(token) } });
  if (!row || row.purpose !== "newsletter_confirm" || row.expiresAt < new Date()) return null;
  if (!row.usedAt) {
    await db.$transaction([
      db.authToken.update({ where: { id: row.id }, data: { usedAt: new Date() } }),
      db.consent.create({ data: { email: row.email, type: "newsletter", granted: true, ip } }),
      // Confirmed subscribers become clients in the CRM (no account, no password), so campaigns can reach them.
      db.customer.upsert({ where: { email: row.email }, create: { email: row.email, acceptsMarketing: true, locale: (row.data as { locale?: string } | null)?.locale ?? "en", source: "newsletter" }, update: { acceptsMarketing: true } }),
      db.auditLog.create({ data: { action: "newsletter.confirmed", entity: "consent", entityId: row.email, ip } }),
    ]);
  }
  return (row.data as { locale?: string } | null)?.locale ?? "en";
}
