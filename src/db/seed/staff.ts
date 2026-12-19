import { createHash } from "node:crypto";
import { base32Encode } from "../../modules/staff/totp";

/** Dev-only staff accounts (seed profile `dev`): `<role>@luxeecho.test`, one per role. Never seeded on staging or production. */
export const DEV_STAFF_PASSWORD = "atelier-admin-dev";
export const DEV_STAFF_ROLES = ["owner", "manager", "ops", "support", "warehouse", "content"] as const;
/** The authenticator secret is derived from the role so automated tests can make codes. */
export const devTotpSecret = (role: string) => base32Encode(createHash("sha256").update(`luxe-echo-dev-totp:${role}`).digest().subarray(0, 20));
