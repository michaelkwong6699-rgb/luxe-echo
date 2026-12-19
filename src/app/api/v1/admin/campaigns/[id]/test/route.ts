import { ok, parseJson } from "@/lib/http/api";
import { rateLimit } from "@/lib/security/rate-limit";
import { fail } from "@/lib/http/api";
import { testSendCampaign, testSendSchema } from "@/modules/crm/campaigns";
import { adminRoute } from "@/modules/staff/route";

export const POST = adminRoute<{ id: string }>("crm", async (req, { params, actor }) => {
  if (!(await rateLimit(`campaign-test:${actor.id}`, 20, 3600))) return fail(429, "rate_limited", "Too many test sends. Try again later.");
  const parsed = await parseJson(req, testSendSchema);
  if ("error" in parsed) return parsed.error;
  return ok({ sent: await testSendCampaign(params.id, parsed.data.emails, actor) });
});
