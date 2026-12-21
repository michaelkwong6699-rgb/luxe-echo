// Build on Vercel. Vercel runs `npm run vercel-build` instead of `npm run build` when the script exists.
//
//   1. Generates the Prisma client for Vercel's runtime.
//   2. Applies pending database migrations when MIGRATE_ON_BUILD=true. Set it for the Production and
//      staging environments only, so a preview of some branch never changes a shared database.
//      Write migrations additive first (add, deploy, then remove later), so the site still running keeps working.
//      The worker's deploy (deploy/lightsail) runs the same command; Prisma's lock keeps them from racing.
//   3. Builds Next.js.
import { execSync } from "node:child_process";

const run = (cmd) => execSync(cmd, { stdio: "inherit" });

run("npx prisma generate");
if (process.env.MIGRATE_ON_BUILD === "true") run("npx prisma migrate deploy");
else console.log("vercel-build: MIGRATE_ON_BUILD is not true, skipping database migrations.");
run("npx next build");
