/**
 * Moves an order to its next status from the command line until the admin (M4) exists. Example:
 *   npx tsx scripts/order-advance.ts LE-2612-0001 qc_sent
 *   npx tsx scripts/order-advance.ts LE-2612-0001 shipped --carrier DHL --tracking 1234567890
 *   npx tsx scripts/order-advance.ts LE-2612-0001 clear-review   (after a person has checked a held order)
 */
import type { OrderStatus } from "@prisma/client";
import { db } from "../src/lib/db";
import { transitionOrder } from "../src/modules/orders/service";
import { nextStatuses } from "../src/modules/orders/state";

async function main() {
  const [number, to, ...rest] = process.argv.slice(2);
  const flag = (n: string) => { const i = rest.indexOf(`--${n}`); return i >= 0 ? rest[i + 1] : undefined; };
  if (!number || !to) throw new Error("usage: order-advance <order number> <status> [--carrier X --tracking Y]");
  const order = await db.order.findUniqueOrThrow({ where: { number } });
  if (to === "clear-review") {
    await db.$transaction([
      db.order.update({ where: { id: order.id }, data: { reviewRequired: false } }),
      db.auditLog.create({ data: { action: "order.review_cleared", entity: "order", entityId: order.id, diff: { flags: order.riskFlags, via: "cli" } } }),
    ]);
    console.log(`${number}: risk review cleared.`);
    return;
  }
  if (order.reviewRequired && to === "shipped") throw new Error(`Order ${number} is held for risk review (${order.riskFlags.join(", ")}); clear it before shipping.`);
  await transitionOrder(order.id, to as OrderStatus, { reason: "cli", carrier: flag("carrier"), tracking: flag("tracking") });
  console.log(`${number}: ${order.status} → ${to}. Next: ${nextStatuses(to as OrderStatus).join(", ") || "—"}`);
}

main()
  .catch((e) => { console.error(String(e instanceof Error ? e.message : e)); process.exitCode = 1; })
  .finally(async () => {
    await db.$disconnect();
    process.exit(); // the email queue keeps a Redis connection open
  });
