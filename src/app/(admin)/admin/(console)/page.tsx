import Link from "next/link";
import { PageHeader, Panel, Table } from "@/components/admin/ui";
import { formatMoney } from "@/lib/currency";
import { can } from "@/lib/rbac";
import { dashboardStats } from "@/modules/dashboard/service";
import { requireStaffPage } from "@/modules/staff/guard";

function Tile({ label, value, href, hint, testId }: { label: string; value: string; href?: string; hint?: string; testId: string }) {
  const body = (
    <>
      <p className="label-caps text-ink-60">{label}</p>
      <p className="display mt-3 text-[36px] leading-none tabular-nums" data-testid={testId}>{value}</p>
      {hint && <p className="mt-2 text-[12px] text-ink-60">{hint}</p>}
    </>
  );
  return href ? <Link href={href} className="block border border-line bg-paper p-5 transition-colors hover:border-ink">{body}</Link> : <div className="border border-line bg-paper p-5">{body}</div>;
}

const pct = (n: number | null) => (n === null ? "—" : `${(n * 100).toFixed(1)}%`);

/** What needs attention today, filtered to what the signed-in role can act on. */
export default async function Dashboard() {
  const staff = await requireStaffPage();
  const s = await dashboardStats(30);
  const sales = can(staff.role, "orders.read");
  return (
    <div className="space-y-8">
      <PageHeader eyebrow="Atelier" title={`Good day${staff.name ? `, ${staff.name.split(" ")[0]}` : ""}.`}>Last {s.days} days, amounts in USD at today&apos;s rates.</PageHeader>
      {sales && (
        <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4" aria-label="Sales">
          <Tile label="GMV" value={formatMoney(s.gmvUsd, "USD")} hint={`Average order ${formatMoney(s.averageOrderUsd, "USD")}`} testId="kpi-gmv" />
          <Tile label="Paid orders" value={String(s.orders)} href="/admin/orders" testId="kpi-orders" />
          <Tile label="Conversion" value={pct(s.conversion)} hint="Paid orders per bag started" testId="kpi-conversion" />
          <Tile label="Refund rate" value={pct(s.refundRate)} hint="Refunded share of GMV" testId="kpi-refunds" />
        </section>
      )}
      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3" aria-label="Work queues">
        {(can(staff.role, "qc") || sales) && <Tile label="QC photographs to take" value={String(s.qcPending)} href="/admin/orders?filter=qc" hint={`${s.qcAwaitingClient} waiting for client approval`} testId="kpi-qc" />}
        {sales && <Tile label="Orders held for review" value={String(s.review)} href="/admin/orders?filter=review" testId="kpi-review" />}
        {can(staff.role, "products") && <Tile label="Low stock variants" value={String(s.lowStockCount)} href="/admin/products?status=active" testId="kpi-lowstock" />}
        {can(staff.role, "tickets") && <Tile label="Open tickets" value={String(s.openTickets)} href={s.overdueTickets ? "/admin/tickets?filter=overdue" : "/admin/tickets"} hint={s.overdueTickets ? `${s.overdueTickets} past their response target` : "All within their response target"} testId="kpi-tickets" />}
        {can(staff.role, "appointments") && <Tile label="Appointments today" value={String(s.appointments)} href="/admin/appointments?filter=today" hint={`${s.appointmentsToConfirm} waiting for confirmation`} testId="kpi-appointments" />}
      </section>
      {can(staff.role, "products") && s.lowStock.length > 0 && (
        <Panel title="Low stock">
          <Table>
            <thead><tr><th>Product</th><th>SKU</th><th className="text-right">Stock</th><th className="text-right">Alert at</th></tr></thead>
            <tbody>
              {s.lowStock.map((v) => (
                <tr key={v.id}>
                  <td><Link className="link-hair" href={`/admin/products/${v.product_id}`}>{v.title}</Link></td>
                  <td className="tabular-nums">{v.sku}</td>
                  <td className="text-right tabular-nums">{v.stock}</td>
                  <td className="text-right tabular-nums text-ink-60">{v.threshold}</td>
                </tr>
              ))}
            </tbody>
          </Table>
        </Panel>
      )}
    </div>
  );
}
