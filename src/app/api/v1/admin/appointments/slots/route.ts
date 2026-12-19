import { ok } from "@/lib/http/api";
import { freeSlots } from "@/modules/crm/appointments";
import { adminRoute } from "@/modules/staff/route";

export const GET = adminRoute("appointments", async (req) => {
  const sp = req.nextUrl.searchParams;
  const from = /^\d{4}-\d{2}-\d{2}$/.test(sp.get("from") ?? "") ? sp.get("from") : null;
  return ok(await freeSlots(from, Math.min(31, Number(sp.get("days") ?? 14) || 14), new Date(), sp.get("exclude") ?? undefined));
});
