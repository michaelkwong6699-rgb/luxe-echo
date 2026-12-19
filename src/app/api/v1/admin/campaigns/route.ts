import { ok, parseJson } from "@/lib/http/api";
import { campaignInputSchema, createCampaign, listCampaigns } from "@/modules/crm/campaigns";
import { adminRoute } from "@/modules/staff/route";

export const GET = adminRoute("crm", async () => ok(await listCampaigns()));

export const POST = adminRoute("crm", async (req, { actor }) => {
  const parsed = await parseJson(req, campaignInputSchema);
  if ("error" in parsed) return parsed.error;
  const c = await createCampaign(parsed.data, actor);
  return ok({ id: c.id }, { status: 201 });
});
