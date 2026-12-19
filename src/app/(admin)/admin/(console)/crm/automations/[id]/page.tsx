import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { PageHeader, Pill, Table } from "@/components/admin/ui";
import { AutomationEditor, type AutomationValues } from "@/components/admin/crm/automation-editor";
import { db } from "@/lib/db";
import { getAutomation } from "@/modules/crm/automations";
import { automationOptions } from "@/modules/crm/automation-options";
import { requireStaffPage } from "@/modules/staff/guard";

const TONE = { done: "success", skipped: "neutral", failed: "danger", scheduled: "warn", running: "info" } as const;

export default async function AutomationPage({ params }: { params: Promise<{ id: string }> }) {
  await requireStaffPage("crm");
  const { id } = await params;
  if (!z.uuid().safeParse(id).success || !(await db.automation.count({ where: { id } }))) notFound();
  const [a, opts] = await Promise.all([getAutomation(id), automationOptions()]);
  return (
    <div className="space-y-8">
      <PageHeader eyebrow="Automation" title={a.name} actions={<Link href="/admin/crm/automations" className="link-hair text-[13px]">All automations</Link>}>
        <Pill tone={a.enabled ? "success" : "neutral"}>{a.enabled ? "on" : "off"}</Pill>
      </PageHeader>
      <AutomationEditor id={a.id} {...opts} initial={{ name: a.name, trigger: a.trigger, conditions: a.conditions, actions: a.actions as AutomationValues["actions"], delayMinutes: a.delayMinutes, enabled: a.enabled }} />
      <section className="space-y-4">
        <h2 className="label-caps">Recent runs</h2>
        <Table>
          <thead><tr><th>Subject</th><th>Client</th><th>Status</th><th>Detail</th><th>Run at</th></tr></thead>
          <tbody>
            {a.runs.map((r) => (
              <tr key={r.id} data-testid="automation-run">
                <td className="font-mono text-[12px]">{r.subjectKey}</td>
                <td>{r.customerId ? <Link className="link-hair" href={`/admin/customers/${r.customerId}`}>{r.email ?? "client"}</Link> : (r.email ?? "—")}</td>
                <td><Pill tone={TONE[r.status as keyof typeof TONE] ?? "neutral"}>{r.status}</Pill></td>
                <td className="max-w-sm truncate text-[12px] text-ink-60">{r.detail ? JSON.stringify(r.detail) : ""}</td>
                <td className="text-ink-60">{r.runAt.toISOString().slice(0, 16).replace("T", " ")}</td>
              </tr>
            ))}
            {!a.runs.length && <tr><td colSpan={5} className="py-8 text-center text-ink-60">No runs yet.</td></tr>}
          </tbody>
        </Table>
      </section>
    </div>
  );
}
