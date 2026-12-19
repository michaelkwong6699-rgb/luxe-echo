import { db } from "@/lib/db";
import { ok, parseJson } from "@/lib/http/api";
import { macroSchema, saveMacro } from "@/modules/crm/tickets";
import { adminRoute } from "@/modules/staff/route";

export const GET = adminRoute("tickets", async () => ok(await db.ticketMacro.findMany({ orderBy: { name: "asc" } })));

export const POST = adminRoute("tickets", async (req, { actor }) => {
  const parsed = await parseJson(req, macroSchema);
  if ("error" in parsed) return parsed.error;
  const m = await saveMacro(null, parsed.data, actor);
  return ok({ id: m.id }, { status: 201 });
});
