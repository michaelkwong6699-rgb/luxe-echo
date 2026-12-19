import { exportProductsCsv } from "@/modules/catalog/csv";
import { audit } from "@/modules/staff/audit";
import { adminRoute } from "@/modules/staff/route";

export const GET = adminRoute("products", async (_req, { actor }) => {
  const csv = await exportProductsCsv();
  await audit({ actorId: actor.id, action: "product.csv_exported", entity: "product", ip: actor.ip });
  const date = new Date().toISOString().slice(0, 10);
  return new Response(csv, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="products-${date}.csv"`, "Cache-Control": "no-store" } });
});
