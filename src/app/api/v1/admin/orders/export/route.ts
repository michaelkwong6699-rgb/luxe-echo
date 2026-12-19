import { exportOrdersCsv } from "@/modules/orders/csv";
import { audit } from "@/modules/staff/audit";
import { adminRoute } from "@/modules/staff/route";

export const GET = adminRoute("orders.read", async (_req, { actor }) => {
  const csv = await exportOrdersCsv();
  await audit({ actorId: actor.id, action: "order.csv_exported", entity: "order", ip: actor.ip });
  return new Response(csv, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="orders-${new Date().toISOString().slice(0, 10)}.csv"`, "Cache-Control": "no-store" } });
});
