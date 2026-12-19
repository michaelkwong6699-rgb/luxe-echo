import { randomBytes } from "node:crypto";
import type { Prisma, StaffRole } from "@prisma/client";
import { z } from "zod";
import { db } from "@/lib/db";
import { AdminError } from "@/lib/http/admin-error";
import { REAL_PROVIDERS, paymentSettingsSchema, type PaymentSettings } from "../payments/config";
import { PROVIDERS, currentPaymentSettings } from "../payments/router";
import { testModeEnabled } from "../payments/test-provider";
import { hashPassword } from "../auth/crypto";
import { audit } from "../staff/audit";
import { ipAllowed, validAllowlistEntry } from "../staff/ip";
import { createStaff, securitySettings } from "../staff/service";
import { SETTING_KEYS, clearSettingsCache, writeSetting } from "./service";

/** Owner settings (DESIGN.md §9): payments, admin security and staff accounts. Every save is audited. */
export interface Actor {
  id: string;
  ip: string | null;
}

// ---------------------------------------------------------------- payments

export async function paymentSettingsView() {
  const { settings, source } = await currentPaymentSettings();
  return {
    source,
    settings,
    testMode: testModeEnabled(),
    providers: REAL_PROVIDERS.map((id) => ({ id, configured: PROVIDERS[id]!.configured(), refunds: Boolean(PROVIDERS[id]!.refund) })),
  };
}

export async function savePaymentSettings(input: PaymentSettings, actor: Actor) {
  const parsed = paymentSettingsSchema.safeParse(input);
  if (!parsed.success) throw new AdminError("invalid", parsed.error.issues[0]?.message ?? "Invalid settings.", 422);
  const { settings: before, source } = await currentPaymentSettings();
  await db.$transaction(async (tx) => {
    await writeSetting(tx, SETTING_KEYS.payments, parsed.data as unknown as Prisma.InputJsonValue);
    await audit({ actorId: actor.id, action: "settings.payments_saved", entity: "setting", entityId: SETTING_KEYS.payments, diff: { from: before, fromSource: source, to: parsed.data } as unknown as Prisma.InputJsonValue, ip: actor.ip }, tx);
  });
  clearSettingsCache();
}

/** Forgets the saved settings, so checkout goes back to the environment variables. */
export async function resetPaymentSettings(actor: Actor) {
  await db.$transaction(async (tx) => {
    const n = await tx.setting.deleteMany({ where: { key: SETTING_KEYS.payments } });
    if (n.count) await audit({ actorId: actor.id, action: "settings.payments_reset", entity: "setting", entityId: SETTING_KEYS.payments, ip: actor.ip }, tx);
  });
  clearSettingsCache();
}

// ---------------------------------------------------------------- admin security

export const securityInputSchema = z.object({
  ipAllowlist: z.array(z.string().trim().min(1).max(64)).max(50).transform((l) => [...new Set(l)]),
});

export async function saveSecurity(input: z.infer<typeof securityInputSchema>, actor: Actor) {
  const bad = input.ipAllowlist.filter((e) => !validAllowlistEntry(e));
  if (bad.length) throw new AdminError("invalid_entry", `Not an IP address or IPv4 range: ${bad.join(", ")}`, 422);
  // Never let a save lock out the person making it.
  if (input.ipAllowlist.length && !ipAllowed(actor.ip, input.ipAllowlist)) {
    throw new AdminError("would_lock_out", `Your current address (${actor.ip ?? "unknown"}) is not in the list. Add it first, or you would be locked out.`, 422);
  }
  const before = await securitySettings();
  await db.$transaction(async (tx) => {
    await writeSetting(tx, SETTING_KEYS.security, { ipAllowlist: input.ipAllowlist });
    await audit({ actorId: actor.id, action: "settings.security_saved", entity: "setting", entityId: SETTING_KEYS.security, diff: { from: before.ipAllowlist, to: input.ipAllowlist }, ip: actor.ip }, tx);
  });
  clearSettingsCache();
}

// ---------------------------------------------------------------- staff

const ROLES = ["owner", "manager", "ops", "support", "warehouse", "content"] as const;

export const staffCreateSchema = z.object({
  email: z.email().max(254).transform((e) => e.toLowerCase()),
  name: z.string().trim().min(1).max(80),
  role: z.enum(ROLES),
});

export const staffUpdateSchema = z.object({
  role: z.enum(ROLES).optional(),
  active: z.boolean().optional(),
  resetTwoFactor: z.literal(true).optional(),
  resetPassword: z.literal(true).optional(),
});

/** A one-time password the new staff member changes by enrolling; shown once to the owner. */
const temporaryPassword = () => randomBytes(12).toString("base64url");

export async function listStaff() {
  return db.staffUser.findMany({ orderBy: [{ active: "desc" }, { role: "asc" }, { email: "asc" }], select: { id: true, email: true, name: true, role: true, active: true, lastLoginAt: true, twoFactorEnabledAt: true, createdAt: true } });
}

export async function addStaff(input: z.infer<typeof staffCreateSchema>, actor: Actor) {
  if (await db.staffUser.findUnique({ where: { email: input.email } })) throw new AdminError("duplicate", "A staff account with this email already exists.");
  const password = temporaryPassword();
  const staff = await createStaff({ ...input, password }, actor);
  return { id: staff.id, temporaryPassword: password };
}

async function assertAnotherOwner(tx: Prisma.TransactionClient, exceptId: string) {
  const owners = await tx.staffUser.count({ where: { role: "owner", active: true, id: { not: exceptId } } });
  if (!owners) throw new AdminError("last_owner", "There must always be at least one active owner.");
}

/**
 * Role, active flag, 2FA reset and password reset. Any of these signs the person out everywhere. Staff
 * cannot change their own role or deactivate themselves, and the last active owner stays an owner.
 */
export async function updateStaff(id: string, input: z.infer<typeof staffUpdateSchema>, actor: Actor) {
  if (id === actor.id && (input.role !== undefined || input.active === false)) throw new AdminError("self", "You cannot change your own role or deactivate yourself.");
  let password: string | null = null;
  await db.$transaction(async (tx) => {
    const before = await tx.staffUser.findUnique({ where: { id } });
    if (!before) throw new AdminError("not_found", "Staff member not found.", 404);
    if (before.role === "owner" && ((input.role && input.role !== "owner") || input.active === false)) await assertAnotherOwner(tx, id);
    const data: Prisma.StaffUserUpdateInput = {};
    if (input.role) data.role = input.role as StaffRole;
    if (input.active !== undefined) data.active = input.active;
    if (input.resetTwoFactor) Object.assign(data, { twoFactorSecret: null, twoFactorEnabledAt: null, twoFactorLastStep: null });
    if (input.resetPassword) {
      password = temporaryPassword();
      data.passwordHash = await hashPassword(password);
    }
    await tx.staffUser.update({ where: { id }, data });
    await tx.session.deleteMany({ where: { staffId: id } });
    await audit({
      actorId: actor.id, action: "staff.updated", entity: "staff", entityId: id, ip: actor.ip,
      diff: { ...(input.role && { role: { from: before.role, to: input.role } }), ...(input.active !== undefined && { active: { from: before.active, to: input.active } }), ...(input.resetTwoFactor && { twoFactor: "reset" }), ...(input.resetPassword && { password: "reset" }) },
    }, tx);
  });
  return { temporaryPassword: password };
}
