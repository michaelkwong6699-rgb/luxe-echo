/**
 * Creates the first owner from BOOTSTRAP_OWNER_EMAIL and BOOTSTRAP_OWNER_PASSWORD when no owner exists yet,
 * so a hosted site can be set up without anyone running a command against its database or passing a
 * password around: the owner types the password into the hosting provider's (sensitive) environment
 * variable. Does nothing once an owner exists; remove the variables after the first sign-in.
 * Run by scripts/vercel-build.mjs. An authenticator app is set up on first sign-in.
 */
import { db } from "../src/lib/db";
import { createStaff } from "../src/modules/staff/service";

export function bootstrapInput(env: Record<string, string | undefined>) {
  const email = env.BOOTSTRAP_OWNER_EMAIL?.trim().toLowerCase();
  const password = env.BOOTSTRAP_OWNER_PASSWORD ?? "";
  if (!email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return { error: "BOOTSTRAP_OWNER_EMAIL is not an email address." } as const;
  if (email.endsWith("@luxeecho.test")) return { error: "BOOTSTRAP_OWNER_EMAIL may not be a dev (@luxeecho.test) address." } as const;
  if (password.length < 12) return { error: "BOOTSTRAP_OWNER_PASSWORD must be at least 12 characters." } as const;
  return { email, password } as const;
}

async function main() {
  const input = bootstrapInput(process.env);
  if ("error" in input) throw new Error(input.error);
  if (await db.staffUser.count({ where: { role: "owner" } })) {
    console.log("staff-bootstrap: an owner already exists; nothing to do. Remove BOOTSTRAP_OWNER_* from the environment.");
    return;
  }
  const staff = await createStaff({ email: input.email, role: "owner", password: input.password }, { id: null, ip: "bootstrap" });
  console.log(`staff-bootstrap: created owner ${staff.email.replace(/(.).+(@.+)/, "$1***$2")}. Sign in at /admin/login and set up the authenticator app.`);
}

if (process.argv[1]?.endsWith("staff-bootstrap.ts")) {
  main()
    .catch((e) => { console.error(String(e instanceof Error ? e.message : e)); process.exitCode = 1; })
    .finally(() => db.$disconnect());
}
