/**
 * Creates a staff account and prints a one-time temporary password. The person enrols an authenticator
 * app on first sign-in (two-step verification is mandatory). Use it to create the first owner:
 *   npm run staff:create -- owner@luxeecho.com owner "Full Name"
 * Roles: owner, manager, ops, support, warehouse, content (DESIGN.md §9).
 */
import { randomBytes } from "node:crypto";
import type { StaffRole } from "@prisma/client";
import { db } from "../src/lib/db";
import { createStaff } from "../src/modules/staff/service";

const ROLES: StaffRole[] = ["owner", "manager", "ops", "support", "warehouse", "content"];

async function main() {
  const [email, role, ...name] = process.argv.slice(2);
  if (!email || !role || !ROLES.includes(role as StaffRole)) throw new Error(`usage: staff:create <email> <${ROLES.join("|")}> [name]`);
  const password = randomBytes(12).toString("base64url");
  const staff = await createStaff({ email, role: role as StaffRole, name: name.join(" ") || null, password }, { id: null, ip: "cli" });
  console.log(`Created ${staff.email} (${staff.role}).\nTemporary password: ${password}\nSign in at /admin/login; an authenticator app is set up on first sign-in.`);
}

main()
  .catch((e) => { console.error(String(e instanceof Error ? e.message : e)); process.exitCode = 1; })
  .finally(() => db.$disconnect());
