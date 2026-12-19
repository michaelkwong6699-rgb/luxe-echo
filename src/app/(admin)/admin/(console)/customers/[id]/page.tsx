import Link from "next/link";
import { notFound } from "next/navigation";
import { Dl, PageHeader, Panel, StatusPill, Table } from "@/components/admin/ui";
import { CustomerForm } from "@/components/admin/customers/customer-form";
import { formatMoney } from "@/lib/currency";
import { can } from "@/lib/rbac";
import { getCustomerForAdmin } from "@/modules/customers/admin";
import { requireStaffPage } from "@/modules/staff/guard";

export default async function CustomerPage({ params }: { params: Promise<{ id: string }> }) {
  const staff = await requireStaffPage("customers");
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const c = await getCustomerForAdmin(id);
  if (!c) notFound();
  const name = [c.firstName, c.lastName].filter(Boolean).join(" ");
  const newsletter = c.consents.find((x) => x.type.startsWith("newsletter"));
  const ordersLink = can(staff.role, "orders.read");
  return (
    <div className="space-y-8">
      <PageHeader eyebrow="Client" title={name || c.email} actions={<Link href="/admin/customers" className="link-hair text-[13px]">All clients</Link>}>{c.email}</PageHeader>
      <div className="grid gap-6 xl:grid-cols-[1fr_360px]">
        <div className="space-y-6">
          <CustomerForm id={c.id} initial={{ firstName: c.firstName ?? "", lastName: c.lastName ?? "", phone: c.phone ?? "", locale: c.locale, currency: c.currency, tags: c.tags, notes: c.notes ?? "" }} />
          <Panel title={`Orders · ${c.orders.length}`}>
            <Table>
              <thead><tr><th>Order</th><th>Placed</th><th>Status</th><th className="text-right">Total</th></tr></thead>
              <tbody>
                {c.orders.map((o) => (
                  <tr key={o.id}>
                    <td>{ordersLink ? <Link className="link-hair" href={`/admin/orders/${o.id}`}>{o.number}</Link> : o.number}</td>
                    <td className="text-ink-60">{o.createdAt.toISOString().slice(0, 10)}</td>
                    <td><StatusPill status={o.status} /></td>
                    <td className="text-right tabular-nums">{formatMoney(o.grandTotal.toString(), o.currency)}</td>
                  </tr>
                ))}
                {!c.orders.length && <tr><td colSpan={4} className="py-6 text-center text-ink-60">No orders yet.</td></tr>}
              </tbody>
            </Table>
          </Panel>
        </div>
        <aside className="space-y-6">
          <Panel title="Summary">
            <Dl rows={[
              ["Lifetime value", formatMoney(c.lifetimeValue.toString(), "USD")],
              ["Paid orders", String(c.orderCount)],
              ["Segment", c.rfmSegment],
              ["Account", c.passwordHash ? "Password" : c.emailVerifiedAt ? "Email link" : "Not claimed"],
              ["Newsletter", newsletter ? (newsletter.granted ? "Subscribed" : "Pending confirmation") : "No"],
              ["Client since", c.createdAt.toISOString().slice(0, 10)],
            ]} />
          </Panel>
          <Panel title="Addresses">
            <ul className="space-y-4 text-[13px]">
              {c.addresses.map((a) => (
                <li key={a.id}>
                  {a.firstName} {a.lastName}{a.isDefault && <span className="text-ink-60"> · default</span>}
                  <span className="block text-ink-60">{[a.line1, a.line2, `${a.postalCode} ${a.city}`, a.region, a.country].filter(Boolean).join(", ")}</span>
                </li>
              ))}
              {!c.addresses.length && <li className="text-ink-60">None saved.</li>}
            </ul>
          </Panel>
        </aside>
      </div>
    </div>
  );
}
