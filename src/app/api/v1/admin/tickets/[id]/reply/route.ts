import { ok, parseJson } from "@/lib/http/api";
import { replySchema, replyToTicket } from "@/modules/crm/tickets";
import { adminRoute } from "@/modules/staff/route";

export const POST = adminRoute<{ id: string }>("tickets", async (req, { params, actor }) => {
  const parsed = await parseJson(req, replySchema);
  if ("error" in parsed) return parsed.error;
  return ok(await replyToTicket(params.id, parsed.data, actor));
});
