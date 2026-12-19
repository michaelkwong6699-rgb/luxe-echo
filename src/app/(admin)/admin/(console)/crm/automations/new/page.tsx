import { PageHeader } from "@/components/admin/ui";
import { AutomationEditor } from "@/components/admin/crm/automation-editor";
import { automationOptions } from "@/modules/crm/automation-options";
import { requireStaffPage } from "@/modules/staff/guard";

export default async function NewAutomationPage() {
  await requireStaffPage("crm");
  return (
    <div className="space-y-8">
      <PageHeader eyebrow="Automations" title="New automation" />
      <AutomationEditor {...await automationOptions()} initial={{ name: "", trigger: "customer.registered", conditions: { combinator: "and", rules: [] }, actions: [{ type: "add_tag", tag: "welcome" }], delayMinutes: 0, enabled: false }} />
    </div>
  );
}
