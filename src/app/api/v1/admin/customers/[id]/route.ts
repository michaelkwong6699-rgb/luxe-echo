import { fail, ok, parseJson } from "@/lib/http/api";
import { customerUpdateSchema, getCustomerForAdmin, updateCustomer } from "@/modules/customers/admin";
import { adminRoute } from "@/modules/staff/route";

type P = { id: string };

export const GET = adminRoute<P>("customers", async (_req, { params }) => {
  const c = await getCustomerForAdmin(params.id);
  if (!c) return fail(404, "not_found", "Client not found.");
  const { passwordHash: _p, ...rest } = c;
  return ok(rest);
});

export const PATCH = adminRoute<P>("customers", async (req, { params, actor }) => {
  const parsed = await parseJson(req, customerUpdateSchema);
  if ("error" in parsed) return parsed.error;
  await updateCustomer(params.id, parsed.data, actor);
  return ok({ id: params.id });
});
