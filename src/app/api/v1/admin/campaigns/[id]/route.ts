import { ok, parseJson } from "@/lib/http/api";
import { campaignInputSchema, campaignStats, getCampaign, updateCampaign } from "@/modules/crm/campaigns";
import { adminRoute } from "@/modules/staff/route";

type P = { id: string };

export const GET = adminRoute<P>("crm", async (_req, { params }) => ok({ ...(await getCampaign(params.id)), stats: await campaignStats(params.id) }));

export const PUT = adminRoute<P>("crm", async (req, { params, actor }) => {
  const parsed = await parseJson(req, campaignInputSchema);
  if ("error" in parsed) return parsed.error;
  await updateCampaign(params.id, parsed.data, actor);
  return ok({ id: params.id });
});
