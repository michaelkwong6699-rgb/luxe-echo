import { ok, parseJson } from "@/lib/http/api";
import { addStaff, listStaff, staffCreateSchema } from "@/modules/settings/admin";
import { adminRoute } from "@/modules/staff/route";

export const GET = adminRoute("staff", async () => ok(await listStaff()));

/** Answers with a temporary password, shown once. The new person sets up 2FA at first sign-in. */
export const POST = adminRoute("staff", async (req, { actor }) => {
  const parsed = await parseJson(req, staffCreateSchema);
  if ("error" in parsed) return parsed.error;
  return ok(await addStaff(parsed.data, actor), { status: 201 });
});
