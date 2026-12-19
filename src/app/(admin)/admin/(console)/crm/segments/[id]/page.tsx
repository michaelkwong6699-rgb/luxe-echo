import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { PageHeader, Pagination, Pill, Table } from "@/components/admin/ui";
import { SegmentEditor } from "@/components/admin/crm/segment-editor";
import { formatMoney } from "@/lib/currency";
import { db } from "@/lib/db";
import { getSegment, segmentMembers } from "@/modules/crm/segments";
import { requireStaffPage } from "@/modules/staff/guard";

export default async function SegmentPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
  await requireStaffPage("crm");
  const { id } = await params;
  const page = z.coerce.number().int().min(1).max(10_000).catch(1).parse((await searchParams).page ?? 1);
  if (!z.uuid().safeParse(id).success || !(await db.segment.count({ where: { id } }))) notFound();
  const [s, members, categories] = await Promise.all([getSegment(id), segmentMembers(id, page), db.category.findMany({ orderBy: { position: "asc" }, select: { slug: true, name: true } })]);
  return (
    <div className="space-y-8">
      <PageHeader eyebrow="Segment" title={s.name} actions={<Link href="/admin/crm/segments" className="link-hair text-[13px]">All segments</Link>}>
        <Pill tone={s.isDynamic ? "info" : "neutral"}>{s.isDynamic ? "dynamic" : "static"}</Pill> {s.memberCount} clients · calculated {s.computedAt?.toISOString().slice(0, 16).replace("T", " ") ?? "never"} UTC
      </PageHeader>
      <SegmentEditor id={s.id} categories={categories} initial={{ name: s.name, description: s.description ?? "", isDynamic: s.isDynamic, rules: s.rules }} />
      <section className="space-y-4">
        <h2 className="label-caps">Members ({members.total})</h2>
        <Table>
          <thead><tr><th>Client</th><th>RFM</th><th className="text-right">Orders</th><th className="text-right">Lifetime value</th><th>Marketing</th></tr></thead>
          <tbody>
            {members.rows.map((c) => (
              <tr key={c.id} data-testid="segment-member">
                <td><Link className="link-hair" href={`/admin/customers/${c.id}`}>{[c.firstName, c.lastName].filter(Boolean).join(" ") || c.email}</Link><span className="block text-[12px] text-ink-60">{c.email}</span></td>
                <td>{c.rfmSegment?.replace("_", " ") ?? "—"}</td>
                <td className="text-right tabular-nums">{c.orderCount}</td>
                <td className="text-right tabular-nums">{formatMoney(c.lifetimeValue, "USD")}</td>
                <td>{c.acceptsMarketing ? "Yes" : <span className="text-ink-60">No</span>}</td>
              </tr>
            ))}
            {!members.rows.length && <tr><td colSpan={5} className="py-8 text-center text-ink-60">No members.</td></tr>}
          </tbody>
        </Table>
        <Pagination page={page} pages={Math.ceil(members.total / 50)} href={(p) => `/admin/crm/segments/${s.id}?page=${p}`} />
      </section>
    </div>
  );
}
