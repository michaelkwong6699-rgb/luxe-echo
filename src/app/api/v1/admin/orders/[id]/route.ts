import { fail, ok } from "@/lib/http/api";
import { getOrderForAdmin } from "@/modules/orders/admin";
import { adminRoute } from "@/modules/staff/route";

export const GET = adminRoute<{ id: string }>(["orders.read", "qc", "shipping"], async (_req, { params }) => {
  const r = await getOrderForAdmin(params.id);
  return r ? ok({ ...r, shipped: Object.fromEntries(r.shipped) }) : fail(404, "not_found", "Order not found.");
});
