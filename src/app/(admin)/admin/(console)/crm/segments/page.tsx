import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { PageHeader, Pill, Table } from "@/components/admin/ui";
import { listSegments } from "@/modules/crm/segments";
import { requireStaffPage } from "@/modules/staff/guard";

export default async function SegmentsPage() {
  await requireStaffPage("crm");
  const rows = await listSegments();
  return (
    <div className="space-y-8">
      <PageHeader eyebrow="Clienteling" title="Segments" actions={<Link href="/admin/crm/segments/new" className={buttonVariants({ size: "sm" })}>New segment</Link>}>
        Dynamic segments are recalculated every night at 03:00 UTC. Static segments are snapshots you take by hand.
      </PageHeader>
      <Table>
        <thead><tr><th>Segment</th><th>Rules</th><th>Type</th><th className="text-right">Clients</th><th>Calculated</th></tr></thead>
        <tbody>
          {rows.map((s) => (
            <tr key={s.id} data-testid="segment-row">
              <td><Link className="link-hair" href={`/admin/crm/segments/${s.id}`}>{s.name}</Link>{s.description && <span className="block text-[12px] text-ink-60">{s.description}</span>}</td>
              <td className="max-w-md text-[13px] text-ink-60">{s.summary}</td>
              <td><Pill tone={s.isDynamic ? "info" : "neutral"}>{s.isDynamic ? "dynamic" : "static"}</Pill></td>
              <td className="text-right tabular-nums">{s.memberCount}</td>
              <td className="text-ink-60">{s.computedAt?.toISOString().slice(0, 16).replace("T", " ") ?? "—"}</td>
            </tr>
          ))}
          {!rows.length && <tr><td colSpan={5} className="py-10 text-center text-ink-60">No segments yet.</td></tr>}
        </tbody>
      </Table>
    </div>
  );
}
