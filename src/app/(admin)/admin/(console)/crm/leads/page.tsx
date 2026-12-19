import { PageHeader } from "@/components/admin/ui";
import { LeadBoard } from "@/components/admin/crm/lead-board";
import { formatMoney } from "@/lib/currency";
import { board } from "@/modules/crm/leads";
import { activeStaff, ago } from "@/modules/crm/staff";
import { requireStaffPage } from "@/modules/staff/guard";

export default async function LeadsPage() {
  await requireStaffPage("crm");
  const [columns, staff] = await Promise.all([board(), activeStaff()]);
  const open = columns.filter((c) => c.stage !== "won" && c.stage !== "lost");
  const pipeline = open.reduce((n, c) => n + c.total, 0);
  const now = new Date();
  return (
    <div className="space-y-8">
      <PageHeader eyebrow="Clienteling" title="Leads">
        {open.reduce((n, c) => n + c.leads.length, 0)} open, {formatMoney(pipeline.toFixed(2), "USD")} estimated in the pipeline
      </PageHeader>
      <LeadBoard
        staff={staff}
        columns={columns.map((c) => ({
          stage: c.stage,
          label: c.label,
          total: c.total,
          leads: c.leads.map((l) => ({ id: l.id, name: l.name ?? l.email ?? "Unnamed", interest: l.interest, value: l.value, owner: l.owner?.name ?? null, inStage: ago(l.stageAt, now), activities: l._count.activities, source: l.source })),
        }))}
      />
    </div>
  );
}
