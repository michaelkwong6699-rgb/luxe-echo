import Link from "next/link";
import { z } from "zod";
import { buttonVariants } from "@/components/ui/button";
import { CsvPanel } from "@/components/admin/csv-panel";
import { PageHeader, Pagination, Pill, Table, inputCls } from "@/components/admin/ui";
import { formatMoney } from "@/lib/currency";
import { listCustomers } from "@/modules/customers/admin";
import { requireStaffPage } from "@/modules/staff/guard";

const query = z.object({
  q: z.string().trim().max(100).optional().catch(undefined),
  tag: z.string().trim().max(32).optional().catch(undefined),
  page: z.coerce.number().int().min(1).max(10_000).catch(1).default(1),
});

export default async function CustomersPage({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  await requireStaffPage("customers");
  const q = query.parse(await searchParams);
  const { rows, total, pages } = await listCustomers(q);
  const href = (page: number) => `/admin/customers?${new URLSearchParams({ ...(q.q && { q: q.q }), ...(q.tag && { tag: q.tag }), page: String(page) })}`;
  return (
    <div className="space-y-8">
      <PageHeader eyebrow="Clienteling" title="Clients">{total} {total === 1 ? "client" : "clients"}{q.tag && <> tagged <Pill>{q.tag}</Pill> <Link className="link-hair" href="/admin/customers">clear</Link></>}</PageHeader>
      <form className="flex gap-3" action="/admin/customers">
        <label className="w-80"><span className="sr-only">Search</span><input name="q" defaultValue={q.q} placeholder="Name, email or phone" className={inputCls} /></label>
        <button className={buttonVariants({ variant: "outline", size: "sm" })}>Search</button>
      </form>
      <Table>
        <thead><tr><th>Client</th><th>Tags</th><th className="text-right">Orders</th><th className="text-right">Lifetime value</th><th>Since</th></tr></thead>
        <tbody>
          {rows.map((c) => (
            <tr key={c.id} data-testid="customer-row">
              <td>
                <Link href={`/admin/customers/${c.id}`} className="link-hair">{[c.firstName, c.lastName].filter(Boolean).join(" ") || c.email}</Link>
                <span className="block text-[12px] text-ink-60">{c.email}</span>
              </td>
              <td className="space-x-1">{c.tags.map((t) => <Link key={t} href={`/admin/customers?tag=${encodeURIComponent(t)}`}><Pill>{t}</Pill></Link>)}</td>
              <td className="text-right tabular-nums">{c.orderCount}</td>
              <td className="text-right tabular-nums">{formatMoney(c.lifetimeValue.toString(), "USD")}</td>
              <td className="text-ink-60">{c.createdAt.toISOString().slice(0, 10)}</td>
            </tr>
          ))}
          {!rows.length && <tr><td colSpan={5} className="py-10 text-center text-ink-60">No clients match.</td></tr>}
        </tbody>
      </Table>
      <Pagination page={q.page} pages={pages} href={href} />
      <CsvPanel kind="customers" />
    </div>
  );
}
