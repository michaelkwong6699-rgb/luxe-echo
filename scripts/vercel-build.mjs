// Build on Vercel. Vercel runs `npm run vercel-build` instead of `npm run build` when the script exists.
//
//   1. Generates the Prisma client for Vercel's runtime.
//   2. Applies pending database migrations when MIGRATE_ON_BUILD=true. Set it for the Production and
//      staging environments only, so a preview of some branch never changes a shared database.
//      Write migrations additive first (add, deploy, then remove later), so the site still running keeps working.
//      The worker's deploy (deploy/lightsail) runs the same command; Prisma's lock keeps them from racing.
//      Uses DATABASE_URL_UNPOOLED when set (Neon), because migrations need a direct connection, not PgBouncer.
//   3. Only with MIGRATE_ON_BUILD=true, for the Vercel-only beta (docs/deploy.md, "Vercel-only beta"):
//      SEED_ON_BUILD=staging seeds the catalogue (idempotent; never the dev profile), and
//      BOOTSTRAP_OWNER_EMAIL / BOOTSTRAP_OWNER_PASSWORD create the first owner if there is none yet.
//   4. Builds Next.js.
import { execSync } from "node:child_process";

const direct = { ...process.env, DATABASE_URL: process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL };
const run = (cmd, env = process.env) => execSync(cmd, { stdio: "inherit", env });

run("npx prisma generate");
if (process.env.MIGRATE_ON_BUILD === "true") {
  run("npx prisma migrate deploy", direct);
  const seed = process.env.SEED_ON_BUILD;
  if (seed === "staging") run("npx tsx src/db/seed/index.ts", { ...direct, SEED_PROFILE: "staging" });
  else if (seed) throw new Error(`SEED_ON_BUILD=${seed}: only "staging" may be seeded on Vercel.`);
  if (process.env.BOOTSTRAP_OWNER_EMAIL) run("npx tsx scripts/staff-bootstrap.ts", direct);
} else console.log("vercel-build: MIGRATE_ON_BUILD is not true, skipping database migrations.");
run("npx next build");
