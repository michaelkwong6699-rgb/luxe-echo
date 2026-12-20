import { z } from "zod";
import { db } from "@/lib/db";
import { audit } from "@/modules/staff/audit";
import { fail, ok, parseJson } from "@/lib/http/api";
import { eraseCustomer, exportCustomerData } from "@/modules/customers/privacy";
import { adminRoute } from "@/modules/staff/route";

type P = { id: string };

/** GET — the client's data as JSON, for an access or portability request received by email. */
export const GET = adminRoute<P>("privacy", async (_req, { params, actor }) => {
  const exists = await db.customer.findUnique({ where: { id: params.id }, select: { id: true } });
  if (!exists) return fail(404, "not_found", "Client not found.");
  const data = await exportCustomerData(params.id);
  await audit({ actorId: actor.id, action: "customer.exported", entity: "customer", entityId: params.id, ip: actor.ip });
  return new Response(JSON.stringify(data, null, 2), {
    headers: { "Content-Type": "application/json; charset=utf-8", "Content-Disposition": `attachment; filename="client-${params.id}.json"`, "Cache-Control": "private, no-store" },
  });
});

const eraseSchema = z.object({ confirm: z.string().trim().toLowerCase().max(254) });

/** POST — erase the client. The request must repeat the client's email address as confirmation. */
export const POST = adminRoute<P>("privacy", async (req, { params, actor }) => {
  const parsed = await parseJson(req, eraseSchema);
  if ("error" in parsed) return parsed.error;
  const c = await db.customer.findUnique({ where: { id: params.id }, select: { email: true, deletedAt: true } });
  if (!c) return fail(404, "not_found", "Client not found.");
  if (parsed.data.confirm !== c.email.toLowerCase()) return fail(422, "confirmation_mismatch", "Type the client's email address exactly to confirm.");
  await eraseCustomer(params.id, { staffId: actor.id, ip: actor.ip });
  return ok({ erased: true });
});
