import Link from "next/link";
import { forbidden } from "next/navigation";
import { z } from "zod";
import { buttonVariants } from "@/components/ui/button";
import { DownloadLink, PageHeader, Pagination, Pill, StatusPill, Table, inputCls } from "@/components/admin/ui";
import { formatMoney } from "@/lib/currency";
import { can } from "@/lib/rbac";
import { ORDER_FILTERS, listOrders } from "@/modules/orders/admin";
import { requireStaffPage } from "@/modules/staff/guard";

const query = z.object({
  q: z.string().trim().max(100).optional().catch(undefined),
  filter: z.enum(ORDER_FILTERS).optional().catch(undefined),
  page: z.coerce.number().int().min(1).max(10_000).catch(1).default(1),
});

const FILTER_LABEL: Record<(typeof ORDER_FILTERS)[number], string> = { all: "All", review: "Needs review", qc: "In QC", to_ship: "To ship", unpaid: "Unpaid" };

export default async function OrdersPage({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await requireStaffPage();
  if (!(["orders.read", "qc", "shipping"] as const).some((a) => can(staff.role, a))) forbidden();
  const q = query.parse(await searchParams);
  // Warehouse staff land on the work queue that is theirs.
  const filter = q.filter ?? (staff.role === "warehouse" ? "qc" : "all");
  const { rows, total, pages } = await listOrders({ ...q, filter });
  const href = (page: number, f = filter) => `/admin/orders?${new URLSearchParams({ ...(q.q && { q: q.q }), filter: f, page: String(page) })}`;
  return (
    <div className="space-y-8">
      <PageHeader eyebrow="Sales" title="Orders" actions={can(staff.role, "orders.read") ? <DownloadLink href="/api/v1/admin/orders/export" className={buttonVariants({ variant: "outline", size: "sm" })} testId="orders-export">Export CSV</DownloadLink> : null}>
        {total} {total === 1 ? "order" : "orders"}
      </PageHeader>
      <nav className="flex flex-wrap gap-5 text-[13px]" aria-label="Order queues">
        {ORDER_FILTERS.map((f) => (
          <Link key={f} href={href(1, f)} aria-current={f === filter ? "page" : undefined} className={f === filter ? "border-b border-ink pb-1" : "pb-1 text-ink-60 hover:text-ink"}>{FILTER_LABEL[f]}</Link>
        ))}
      </nav>
      <form className="flex gap-3" action="/admin/orders">
        <input type="hidden" name="filter" value={filter} />
        <label className="w-72"><span className="sr-only">Search</span><input name="q" defaultValue={q.q} placeholder="Order number or email" className={inputCls} /></label>
        <button className={buttonVariants({ variant: "outline", size: "sm" })}>Search</button>
      </form>
      <Table>
        <thead><tr><th>Order</th><th>Placed</th><th>Client</th><th>Status</th><th>Fulfilment</th><th className="text-right">Total</th></tr></thead>
        <tbody>
          {rows.map((o) => (
            <tr key={o.id} data-testid="order-row">
              <td>
                <Link href={`/admin/orders/${o.id}`} className="link-hair tabular-nums">{o.number}</Link>
                {o.reviewRequired && <span className="ml-2"><Pill tone="danger">Review</Pill></span>}
              </td>
              <td className="text-ink-60">{o.createdAt.toISOString().slice(0, 16).replace("T", " ")}</td>
              <td>{o.email}</td>
              <td><StatusPill status={o.status} /></td>
              <td className="text-ink-60">{o.fulfillmentStatus}</td>
              <td className="text-right tabular-nums">{formatMoney(o.grandTotal.toString(), o.currency)}</td>
            </tr>
          ))}
          {!rows.length && <tr><td colSpan={6} className="py-10 text-center text-ink-60">No orders here.</td></tr>}
        </tbody>
      </Table>
      <Pagination page={q.page} pages={pages} href={(p) => href(p)} />
    </div>
  );
}
