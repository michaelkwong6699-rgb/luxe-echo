import { ok, parseJson } from "@/lib/http/api";
import { getTicketForAdmin, ticketUpdateSchema, updateTicket } from "@/modules/crm/tickets";
import { adminRoute } from "@/modules/staff/route";

type P = { id: string };

export const GET = adminRoute<P>("tickets", async (_req, { params }) => ok(await getTicketForAdmin(params.id)));

export const PATCH = adminRoute<P>("tickets", async (req, { params, actor }) => {
  const parsed = await parseJson(req, ticketUpdateSchema);
  if ("error" in parsed) return parsed.error;
  await updateTicket(params.id, parsed.data, actor);
  return ok({ id: params.id });
});
