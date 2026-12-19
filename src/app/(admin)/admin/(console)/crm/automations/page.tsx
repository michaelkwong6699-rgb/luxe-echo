import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { PageHeader, Pill, Table } from "@/components/admin/ui";
import { listAutomations, TRIGGERS, type Trigger } from "@/modules/crm/automations";
import { requireStaffPage } from "@/modules/staff/guard";

const ACTION_LABEL: Record<string, string> = { send_email: "Send email", add_tag: "Tag", create_ticket: "Create ticket", add_to_segment: "Add to segment" };

export default async function AutomationsPage() {
  await requireStaffPage("crm");
  const rows = await listAutomations();
  return (
    <div className="space-y-8">
      <PageHeader eyebrow="Clienteling" title="Automations" actions={<Link href="/admin/crm/automations/new" className={buttonVariants({ size: "sm" })}>New automation</Link>}>
        Each automation runs at most once per order, bag, appointment or client.
      </PageHeader>
      <Table>
        <thead><tr><th>Automation</th><th>When</th><th>If</th><th>Then</th><th className="text-right">Runs</th><th>Status</th></tr></thead>
        <tbody>
          {rows.map((a) => (
            <tr key={a.id} data-testid="automation-row">
              <td><Link className="link-hair" href={`/admin/crm/automations/${a.id}`}>{a.name}</Link></td>
              <td className="text-[13px]">{TRIGGERS[a.trigger as Trigger] ?? a.trigger}{a.delayMinutes ? <span className="block text-ink-60">after {fmtDelay(a.delayMinutes)}</span> : null}</td>
              <td className="max-w-xs text-[13px] text-ink-60">{a.conditionsSummary}</td>
              <td className="text-[13px]">{(a.actions as { type: string }[]).map((x) => ACTION_LABEL[x.type] ?? x.type).join(", ")}</td>
              <td className="text-right tabular-nums">{a._count.runs}</td>
              <td><Pill tone={a.enabled ? "success" : "neutral"}>{a.enabled ? "on" : "off"}</Pill></td>
            </tr>
          ))}
          {!rows.length && <tr><td colSpan={6} className="py-10 text-center text-ink-60">No automations yet.</td></tr>}
        </tbody>
      </Table>
    </div>
  );
}

function fmtDelay(m: number) {
  if (m % 1440 === 0) return `${m / 1440} ${m === 1440 ? "day" : "days"}`;
  if (m % 60 === 0) return `${m / 60} ${m === 60 ? "hour" : "hours"}`;
  return `${m} minutes`;
}
