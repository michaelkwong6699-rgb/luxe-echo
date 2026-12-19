import { ok, parseJson } from "@/lib/http/api";
import { campaignInputSchema, previewCampaign } from "@/modules/crm/campaigns";
import { adminRoute } from "@/modules/staff/route";

/** Read-only render of the email as it would look (sample first name, no tracking). */
export const POST = adminRoute("crm", async (req) => {
  const parsed = await parseJson(req, campaignInputSchema.pick({ subject: true, preheader: true, blocks: true }));
  if ("error" in parsed) return parsed.error;
  const r = await previewCampaign(parsed.data);
  return ok({ subject: r.subject, html: r.html, text: r.text });
});
