import { PrismaClient } from "@prisma/client";

/** Pieces the e2e suite buys. Their stock is topped up before each run so repeated runs never sell out. */
export const E2E_PRODUCTS = ["coda-clutch", "tacet-pouch", "cadence-tote", "stave-penny-loafer"];

export default async function globalSetup() {
  const url = process.env.DATABASE_URL ?? "postgresql://luxe:luxe@localhost:5432/luxe_echo";
  // Only ever touch a local database.
  if (!/@(localhost|127\.0\.0\.1|postgres):/.test(url)) return;
  const db = new PrismaClient({ datasourceUrl: url });
  try {
    await db.variant.updateMany({ where: { product: { slug: { in: E2E_PRODUCTS } }, stock: { lt: 50 } }, data: { stock: 50 } });
    // Dev staff sign in with generated authenticator codes; forget the last used step so a rerun can sign in at once.
    await db.staffUser.updateMany({ where: { email: { endsWith: "@luxeecho.test" } }, data: { twoFactorLastStep: null } });
    // Admin tests change these; start each run from the environment's payment settings and an open allowlist.
    await db.setting.deleteMany({ where: { key: { in: ["payments", "admin.security"] } } });
  } finally {
    await db.$disconnect();
  }
}
