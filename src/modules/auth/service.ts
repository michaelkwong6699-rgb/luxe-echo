import { db } from "@/lib/db";
import { BRAND } from "@/lib/brand";
import { queueEmail } from "../email/service";
import { hashPassword, newToken, sha256, verifyPassword } from "./crypto";
import { emitTrigger } from "../crm/automations";

export class AuthError extends Error {
  constructor(public code: "email_taken" | "invalid_credentials" | "invalid_token", message: string, public status = 401) {
    super(message);
  }
}

const MAGIC_LINK_MINUTES = 20;

/** Attach the customer's earlier guest orders (same email) once they own the address. */
async function claimGuestOrders(customerId: string, email: string) {
  await db.order.updateMany({ where: { email, customerId: null }, data: { customerId } });
}

export async function register(input: { email: string; password: string; firstName: string; lastName: string; acceptsMarketing: boolean }, ip?: string, source?: string | null) {
  const existing = await db.customer.findUnique({ where: { email: input.email } });
  if (existing?.passwordHash) throw new AuthError("email_taken", "An account already exists for this email. Sign in instead.", 409);
  const passwordHash = await hashPassword(input.password);
  const customer = existing
    ? await db.customer.update({ where: { id: existing.id }, data: { passwordHash, firstName: input.firstName, lastName: input.lastName, deletedAt: null } })
    : await db.customer.create({ data: { email: input.email, passwordHash, firstName: input.firstName, lastName: input.lastName, source: source ?? null } });
  if (input.acceptsMarketing) await db.consent.create({ data: { customerId: customer.id, email: input.email, type: "newsletter.pending", granted: false, ip } });
  await db.auditLog.create({ data: { action: "customer.registered", entity: "customer", entityId: customer.id, ip } });
  await emitTrigger("customer.registered", { subjectKey: `customer:${customer.id}`, email: customer.email, customerId: customer.id });
  return customer;
}

export async function login(email: string, password: string, ip?: string) {
  const customer = await db.customer.findUnique({ where: { email } });
  // Always run the hash so response time does not reveal whether the email exists.
  const valid = await verifyPassword(password, customer?.passwordHash ?? "scrypt$32768$8$1$AAAAAAAAAAAAAAAAAAAAAA$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA");
  if (!customer || !valid || customer.deletedAt) throw new AuthError("invalid_credentials", "That email and password don't match.");
  await db.auditLog.create({ data: { action: "customer.login", entity: "customer", entityId: customer.id, ip } });
  return customer;
}

/** Always succeeds from the caller's point of view, so it cannot be used to discover accounts. */
export async function sendMagicLink(email: string, locale: string, next = "/account") {
  const token = newToken();
  await db.authToken.create({ data: { email, purpose: "magic_link", tokenHash: sha256(token), data: { next }, expiresAt: new Date(Date.now() + MAGIC_LINK_MINUTES * 60_000) } });
  const url = `${BRAND.siteUrl}/api/v1/auth/magic-link/verify?token=${token}&locale=${locale}`;
  await queueEmail({ to: email, template: "magicLink", data: { url } });
}

/** Consumes a one-time token; creates the customer on first sign-in (email ownership is proven). */
export async function consumeMagicLink(token: string) {
  const row = await db.authToken.findUnique({ where: { tokenHash: sha256(token) } });
  if (!row || row.purpose !== "magic_link" || row.usedAt || row.expiresAt < new Date()) throw new AuthError("invalid_token", "This link has expired. Request a new one.");
  const used = await db.authToken.updateMany({ where: { id: row.id, usedAt: null }, data: { usedAt: new Date() } });
  if (used.count !== 1) throw new AuthError("invalid_token", "This link has already been used.");
  const customer = await db.customer.upsert({
    where: { email: row.email },
    create: { email: row.email, emailVerifiedAt: new Date() },
    update: { emailVerifiedAt: new Date(), deletedAt: null },
  });
  await claimGuestOrders(customer.id, customer.email);
  await db.auditLog.create({ data: { action: "customer.magic_link_login", entity: "customer", entityId: customer.id } });
  return { customer, next: ((row.data as { next?: string } | null)?.next ?? "/account") };
}

/** Erases personal data but keeps orders (anonymised) for accounting. */
export async function deleteAccount(customerId: string) {
  const anon = `deleted+${customerId}@invalid.luxeecho`;
  await db.$transaction([
    db.session.deleteMany({ where: { customerId } }),
    db.address.deleteMany({ where: { customerId } }),
    db.wishlistItem.deleteMany({ where: { customerId } }),
    db.customer.update({ where: { id: customerId }, data: { email: anon, firstName: null, lastName: null, phone: null, passwordHash: null, acceptsMarketing: false, sizeProfile: undefined, deletedAt: new Date() } }),
    db.auditLog.create({ data: { action: "customer.deleted", entity: "customer", entityId: customerId } }),
  ]);
}
