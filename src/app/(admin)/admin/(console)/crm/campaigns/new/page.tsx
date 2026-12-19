import { PageHeader } from "@/components/admin/ui";
import { CampaignEditor } from "@/components/admin/crm/campaign-editor";
import { campaignOptions } from "@/modules/crm/campaign-options";
import { requireStaffPage } from "@/modules/staff/guard";

export default async function NewCampaignPage() {
  await requireStaffPage("crm");
  const opts = await campaignOptions();
  return (
    <div className="space-y-8">
      <PageHeader eyebrow="Campaigns" title="New campaign" />
      <CampaignEditor {...opts} status="draft" initial={{ name: "", subject: "", preheader: "", segmentId: "", blocks: [{ type: "heading", text: "A new season in the atelier" }, { type: "text", text: "Dear {{first_name|client}},\n\nWrite your message here." }, { type: "button", label: "Discover", url: "/en" }] }} />
    </div>
  );
}
