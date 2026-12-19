import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { PageHeader, Pill, Table } from "@/components/admin/ui";
import { listCampaigns } from "@/modules/crm/campaigns";
import { requireStaffPage } from "@/modules/staff/guard";

const TONE = { draft: "neutral", scheduled: "warn", sending: "info", sent: "success", cancelled: "neutral" } as const;

export default async function CampaignsPage() {
  await requireStaffPage("crm");
  const rows = await listCampaigns();
  return (
    <div className="space-y-8">
      <PageHeader eyebrow="Clienteling" title="Campaigns" actions={<Link href="/admin/crm/campaigns/new" className={buttonVariants({ size: "sm" })}>New campaign</Link>}>
        Emails go only to clients who have opted in, and every one carries an unsubscribe link.
      </PageHeader>
      <Table>
        <thead><tr><th>Campaign</th><th>Segment</th><th>Status</th><th className="text-right">Recipients</th><th>When</th></tr></thead>
        <tbody>
          {rows.map((c) => (
            <tr key={c.id} data-testid="campaign-row">
              <td><Link className="link-hair" href={`/admin/crm/campaigns/${c.id}`}>{c.name}</Link><span className="block text-[12px] text-ink-60">{c.subject}</span></td>
              <td>{c.segment?.name ?? <span className="text-ink-60">None</span>}</td>
              <td><Pill tone={TONE[c.status as keyof typeof TONE] ?? "neutral"}>{c.status}</Pill></td>
              <td className="text-right tabular-nums">{c._count.recipients || "—"}</td>
              <td className="text-ink-60">{(c.sentAt ?? c.scheduledAt)?.toISOString().slice(0, 16).replace("T", " ") ?? "—"}</td>
            </tr>
          ))}
          {!rows.length && <tr><td colSpan={5} className="py-10 text-center text-ink-60">No campaigns yet.</td></tr>}
        </tbody>
      </Table>
    </div>
  );
}
