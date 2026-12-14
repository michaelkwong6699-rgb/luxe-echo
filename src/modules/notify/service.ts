import { db } from "@/lib/db";
import type { NewsletterInput } from "./schema";

/**
 * Record a newsletter sign-up as a *pending* consent (double opt-in, DESIGN.md §7.1).
 * The confirmation email and the granted=true record are sent by the notify worker (M3).
 */
export async function requestNewsletterSubscription(input: NewsletterInput, meta: { ip?: string; requestId?: string }) {
  await db.$transaction([
    db.consent.create({ data: { email: input.email, type: "newsletter.pending", granted: false, ip: meta.ip } }),
    db.auditLog.create({
      data: { action: "newsletter.requested", entity: "consent", entityId: input.email, diff: { locale: input.locale }, ip: meta.ip, requestId: meta.requestId },
    }),
  ]);
}
