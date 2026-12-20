import type { StaffRole, StaffUser } from "@prisma/client";
import QRCode from "qrcode";
import { z } from "zod";
import { db } from "@/lib/db";
import { rateLimit } from "@/lib/security/rate-limit";
import { DUMMY_HASH, hashPassword, needsRehash, newToken, sha256, verifyPassword } from "../auth/crypto";
import { readSetting, SETTING_KEYS } from "../settings/service";
import { audit } from "./audit";
import { ipAllowed } from "./ip";
import { newTotpSecret, otpauthUrl, verifyTotp } from "./totp";

/**
 * Staff sign-in (DESIGN.md §9): password, then a mandatory authenticator code (staff without one must
 * enrol first). Sessions end after 15 minutes without activity and after 12 hours in any case.
 */
export const IDLE_MINUTES = 15;
export const MAX_SESSION_HOURS = 12;
const MFA_TOKEN_MINUTES = 10;

export class StaffAuthError extends Error {
  constructor(public code: "invalid_credentials" | "rate_limited" | "ip_blocked" | "invalid_code" | "expired", message: string, public status = 401) {
    super(message);
  }
}

export const securitySchema = z.object({ ipAllowlist: z.array(z.string()).default([]) });
export type SecuritySettings = z.infer<typeof securitySchema>;

export async function securitySettings(): Promise<SecuritySettings> {
  return (await readSetting(SETTING_KEYS.security, securitySchema)) ?? { ipAllowlist: [] };
}

export async function assertIpAllowed(ip: string | null) {
  const { ipAllowlist } = await securitySettings();
  if (!ipAllowed(ip, ipAllowlist)) throw new StaffAuthError("ip_blocked", "Access from this network is not allowed.", 403);
}

/** Step 1: email and password. Returns a short-lived token for the authenticator step. */
export async function startStaffLogin(email: string, password: string, meta: { ip: string | null }) {
  await assertIpAllowed(meta.ip);
  const e = email.trim().toLowerCase();
  if (!(await rateLimit(`admin-login:${meta.ip ?? "?"}`, 10, 900)) || !(await rateLimit(`admin-login-email:${e}`, 5, 900))) {
    throw new StaffAuthError("rate_limited", "Too many attempts. Please wait 15 minutes.", 429);
  }
  const staff = await db.staffUser.findUnique({ where: { email: e } });
  const okPw = await verifyPassword(password, staff?.passwordHash ?? DUMMY_HASH).catch(() => false);
  if (!staff || !staff.active || !okPw) {
    await audit({ actorId: staff?.id ?? null, action: "staff.login_failed", entity: "staff", entityId: staff?.id, diff: { email: e }, ip: meta.ip });
    throw new StaffAuthError("invalid_credentials", "Email or password is incorrect.");
  }
  if (needsRehash(staff.passwordHash)) await db.staffUser.update({ where: { id: staff.id }, data: { passwordHash: await hashPassword(password) } });
  const token = newToken();
  await db.authToken.create({ data: { email: e, purpose: "staff_mfa", tokenHash: sha256(token), data: { staffId: staff.id }, expiresAt: new Date(Date.now() + MFA_TOKEN_MINUTES * 60_000) } });
  return { token, step: staff.twoFactorEnabledAt ? ("verify" as const) : ("enroll" as const) };
}

async function staffForMfaToken(token: string) {
  const row = await db.authToken.findUnique({ where: { tokenHash: sha256(token) } });
  if (!row || row.purpose !== "staff_mfa" || row.usedAt || row.expiresAt < new Date()) throw new StaffAuthError("expired", "Your sign-in has expired. Please start again.");
  const staffId = (row.data as { staffId?: string } | null)?.staffId;
  const staff = staffId ? await db.staffUser.findUnique({ where: { id: staffId } }) : null;
  if (!staff || !staff.active) throw new StaffAuthError("expired", "Your sign-in has expired. Please start again.");
  return { row, staff };
}

/** Enrolment: the secret is kept (not yet enabled) until a code from it is confirmed. */
export async function enrollmentFor(token: string) {
  const { staff } = await staffForMfaToken(token);
  if (staff.twoFactorEnabledAt) return { enrolled: true as const };
  const secret = staff.twoFactorSecret ?? newTotpSecret();
  if (!staff.twoFactorSecret) await db.staffUser.update({ where: { id: staff.id }, data: { twoFactorSecret: secret } });
  const url = otpauthUrl(secret, staff.email);
  const qrSvg = await QRCode.toString(url, { type: "svg", margin: 1, color: { dark: "#1A1A1A", light: "#00000000" } });
  return { enrolled: false as const, secret, qrSvg };
}

/** Step 2: the authenticator code. Creates the admin session. */
export async function completeStaffLogin(token: string, code: string, meta: { ip: string | null; userAgent?: string | null }) {
  await assertIpAllowed(meta.ip);
  if (!(await rateLimit(`admin-mfa:${sha256(token).slice(0, 16)}`, 5, 600))) throw new StaffAuthError("rate_limited", "Too many attempts. Please start again in a few minutes.", 429);
  const { row, staff } = await staffForMfaToken(token);
  if (!staff.twoFactorSecret) throw new StaffAuthError("expired", "Please start again.");
  const step = verifyTotp(staff.twoFactorSecret, code, { lastStep: staff.twoFactorLastStep });
  if (step === null) {
    await audit({ actorId: staff.id, action: "staff.mfa_failed", entity: "staff", entityId: staff.id, ip: meta.ip });
    throw new StaffAuthError("invalid_code", "That code didn't match. Check the time on your device and try again.");
  }
  const used = await db.authToken.updateMany({ where: { id: row.id, usedAt: null }, data: { usedAt: new Date() } });
  if (used.count !== 1) throw new StaffAuthError("expired", "Your sign-in has expired. Please start again.");
  const sessionToken = newToken();
  await db.$transaction(async (tx) => {
    await tx.staffUser.update({ where: { id: staff.id }, data: { twoFactorLastStep: step, lastLoginAt: new Date(), ...(!staff.twoFactorEnabledAt && { twoFactorEnabledAt: new Date() }) } });
    await tx.session.create({ data: { token: sha256(sessionToken), staffId: staff.id, expiresAt: new Date(Date.now() + IDLE_MINUTES * 60_000), ipAddress: meta.ip ?? undefined, userAgent: meta.userAgent ?? undefined } });
    await audit({ actorId: staff.id, action: staff.twoFactorEnabledAt ? "staff.login" : "staff.mfa_enrolled", entity: "staff", entityId: staff.id, ip: meta.ip }, tx);
  });
  return sessionToken;
}

export type StaffContext = Pick<StaffUser, "id" | "email" | "name" | "role">;

/** Resolves an admin session, sliding its 15-minute idle window. */
export async function staffForSession(token: string | undefined): Promise<StaffContext | null> {
  if (!token) return null;
  const s = await db.session.findUnique({ where: { token: sha256(token) }, include: { staff: true } });
  const now = Date.now();
  if (!s?.staff || !s.staff.active || s.expiresAt.getTime() <= now || s.createdAt.getTime() < now - MAX_SESSION_HOURS * 3_600_000) return null;
  // Extend at most once a minute to keep writes low.
  if (s.expiresAt.getTime() - now < (IDLE_MINUTES - 1) * 60_000) {
    await db.session.update({ where: { id: s.id }, data: { expiresAt: new Date(now + IDLE_MINUTES * 60_000) } });
  }
  return { id: s.staff.id, email: s.staff.email, name: s.staff.name, role: s.staff.role };
}

export async function endStaffSession(token: string | undefined, meta: { ip: string | null }) {
  if (!token) return;
  const s = await db.session.findUnique({ where: { token: sha256(token) } });
  if (!s?.staffId) return;
  await db.session.delete({ where: { id: s.id } });
  await audit({ actorId: s.staffId, action: "staff.logout", entity: "staff", entityId: s.staffId, ip: meta.ip });
}

/** Creates a staff account with a temporary password; they enrol an authenticator on first sign-in. */
export async function createStaff(input: { email: string; name?: string | null; role: StaffRole; password: string }, actor: { id: string | null; ip?: string | null }) {
  const email = input.email.trim().toLowerCase();
  return db.$transaction(async (tx) => {
    const staff = await tx.staffUser.create({ data: { email, name: input.name ?? null, role: input.role, passwordHash: await hashPassword(input.password) } });
    await audit({ actorId: actor.id, action: "staff.created", entity: "staff", entityId: staff.id, diff: { email, role: input.role }, ip: actor.ip }, tx);
    return staff;
  });
}
