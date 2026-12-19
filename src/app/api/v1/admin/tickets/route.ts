import { ok, parseJson } from "@/lib/http/api";
import { createTicket, listTickets, staffTicketSchema, TICKET_FILTERS } from "@/modules/crm/tickets";
import { adminRoute } from "@/modules/staff/route";

export const GET = adminRoute("tickets", async (req, { staff }) => {
  const sp = req.nextUrl.searchParams;
  const filter = (TICKET_FILTERS as readonly string[]).includes(sp.get("filter") ?? "") ? (sp.get("filter") as (typeof TICKET_FILTERS)[number]) : "open";
  return ok(await listTickets({ filter, q: sp.get("q") ?? undefined, staffId: staff.id, page: Math.max(1, Number(sp.get("page") ?? 1) || 1) }));
});

/** Staff log a phone call or a WhatsApp/email conversation that did not arrive through an inbound channel. */
export const POST = adminRoute("tickets", async (req, { actor }) => {
  const parsed = await parseJson(req, staffTicketSchema);
  if ("error" in parsed) return parsed.error;
  const t = await createTicket({ ...parsed.data, actor });
  return ok({ id: t.id, number: t.number }, { status: 201 });
});
