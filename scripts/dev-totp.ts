/**
 * Prints the current authenticator code (and the secret, to add to an app) for a dev seed staff account.
 * Local development only: the dev accounts never exist on staging or production.
 *   npm run staff:dev-code -- owner
 */
import { DEV_STAFF_ROLES, devTotpSecret } from "../src/db/seed/staff";
import { STEP_SECONDS, timeStep, totpAt } from "../src/modules/staff/totp";

const role = process.argv[2] ?? "";
if (!(DEV_STAFF_ROLES as readonly string[]).includes(role)) {
  console.error(`Usage: npm run staff:dev-code -- <${DEV_STAFF_ROLES.join("|")}>`);
  process.exit(1);
}
const secret = devTotpSecret(role);
const left = STEP_SECONDS - (Math.floor(Date.now() / 1000) % STEP_SECONDS);
console.log(`${role}@luxeecho.test  code ${totpAt(secret, timeStep())}  (valid ~${left}s; each code works once)`);
console.log(`secret for an authenticator app: ${secret}`);
