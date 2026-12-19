import Link from "next/link";
import { notFound } from "next/navigation";
import { Dl, PageHeader, Panel, Pill } from "@/components/admin/ui";
import { LeadDetail } from "@/components/admin/crm/lead-detail";
import { formatMoney } from "@/lib/currency";
import { db } from "@/lib/db";
import { getLead, STAGE_LABELS, type Stage } from "@/modules/crm/leads";
import { activeStaff, ago } from "@/modules/crm/staff";
import { requireStaffPage } from "@/modules/staff/guard";

export default async function LeadPage({ params }: { params: Promise<{ id: string }> }) {
  await requireStaffPage("crm");
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id) || !(await db.lead.count({ where: { id } }))) notFound();
  const [l, staff] = await Promise.all([getLead(id), activeStaff()]);
  return (
    <div className="space-y-8">
      <PageHeader eyebrow="Lead" title={l.name ?? l.email ?? "Lead"} actions={<Link href="/admin/crm/leads" className="link-hair text-[13px]">All leads</Link>}>
        <Pill tone="info">{STAGE_LABELS[l.stage as Stage]}</Pill> for {ago(l.stageAt)} · {l.value ? formatMoney(l.value, "USD") : "no estimate"}
      </PageHeader>
      <div className="grid gap-8 lg:grid-cols-[1fr_320px]">
        <LeadDetail
          id={l.id}
          stage={l.stage}
          staff={staff}
          initial={{ name: l.name ?? "", email: l.email ?? "", phone: l.phone ?? "", interest: l.interest ?? "", source: l.source, value: l.value ?? "", ownerId: l.ownerId ?? "", notes: l.notes ?? "" }}
          activities={l.activities.map((a) => ({ id: a.id, type: a.type, body: a.body, by: a.staff.name, at: a.createdAt.toISOString() }))}
        />
        <aside className="space-y-6">
          <Panel title="Client">
            {l.customer ? (
              <Dl rows={[
                ["Account", <Link key="c" className="link-hair" href={`/admin/customers/${l.customer.id}`}>{l.customer.email}</Link>],
                ["Orders", l.customer.orderCount],
                ["Lifetime value", formatMoney(l.customer.lifetimeValue.toFixed(2), "USD")],
                ["RFM", l.customer.rfmSegment?.replace("_", " ") ?? "—"],
              ]} />
            ) : <p className="text-[14px] text-ink-60">No client account with this email yet.</p>}
          </Panel>
          <Panel title="Record">
            <Dl rows={[["Source", l.source.replace("_", " ")], ["Owner", l.owner?.name ?? "—"], ["Created", l.createdAt.toISOString().slice(0, 10)]]} />
          </Panel>
        </aside>
      </div>
    </div>
  );
}
