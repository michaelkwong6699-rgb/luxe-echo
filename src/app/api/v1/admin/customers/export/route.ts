import { exportCustomersCsv } from "@/modules/customers/admin";
import { audit } from "@/modules/staff/audit";
import { adminRoute } from "@/modules/staff/route";

export const GET = adminRoute("customers", async (_req, { actor }) => {
  const csv = await exportCustomersCsv();
  await audit({ actorId: actor.id, action: "customer.csv_exported", entity: "customer", ip: actor.ip });
  return new Response(csv, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="clients-${new Date().toISOString().slice(0, 10)}.csv"`, "Cache-Control": "no-store" } });
});
