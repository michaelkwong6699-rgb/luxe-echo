import Link from "next/link";
import { notFound } from "next/navigation";
import { Dl, PageHeader, Panel, Pill, StatusPill, Table } from "@/components/admin/ui";
import { CustomerForm } from "@/components/admin/customers/customer-form";
import { PrivacyPanel } from "@/components/admin/customers/privacy-panel";
import { formatMoney } from "@/lib/currency";
import { can } from "@/lib/rbac";
import { getCustomerForAdmin } from "@/modules/customers/admin";
import { customer360 } from "@/modules/crm/customer360";
import { TOPIC_LABELS } from "@/modules/crm/appointments";
import { ticketRef } from "@/modules/crm/tickets";
import { requireStaffPage } from "@/modules/staff/guard";

export default async function CustomerPage({ params }: { params: Promise<{ id: string }> }) {
  const staff = await requireStaffPage("customers");
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const c = await getCustomerForAdmin(id);
  if (!c) notFound();
  const name = [c.firstName, c.lastName].filter(Boolean).join(" ");
  const x = await customer360(c.id, c.email);
  const pct = (n: number | null) => (n === null ? "—" : `${Math.round(n * 100)}%`);
  const prefs = (rows: { value: string; count: number }[]) => (rows.length ? rows.map((r) => `${r.value} (${r.count})`).join(", ") : "—");
  const ticketsLink = can(staff.role, "tickets");
  const apptLink = can(staff.role, "appointments");
  const crm = can(staff.role, "crm");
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
          <div className="grid gap-6 md:grid-cols-2">
            <Panel title={`Client Care · ${x.tickets.length}`}>
              <ul className="space-y-2 text-[13px]" data-testid="c360-tickets">
                {x.tickets.map((t) => (
                  <li key={t.id} className="flex justify-between gap-3">
                    <span className="truncate">{ticketsLink ? <Link className="link-hair" href={`/admin/tickets/${t.id}`}>{ticketRef(t.number)} {t.subject}</Link> : `${ticketRef(t.number)} ${t.subject}`}</span>
                    <span className="shrink-0 text-ink-60">{t.status}</span>
                  </li>
                ))}
                {!x.tickets.length && <li className="text-ink-60">No tickets.</li>}
              </ul>
            </Panel>
            <Panel title={`Appointments · ${x.appointments.length}`}>
              <ul className="space-y-2 text-[13px]" data-testid="c360-appointments">
                {x.appointments.map((a) => (
                  <li key={a.id} className="flex justify-between gap-3">
                    <span className="truncate">{apptLink ? <Link className="link-hair" href={`/admin/appointments/${a.id}`}>{a.startsAt.toISOString().slice(0, 10)} · {TOPIC_LABELS[a.topic as keyof typeof TOPIC_LABELS] ?? a.topic}</Link> : `${a.startsAt.toISOString().slice(0, 10)} · ${a.topic}`}</span>
                    <span className="shrink-0 text-ink-60">{a.status.replace("_", " ")}</span>
                  </li>
                ))}
                {!x.appointments.length && <li className="text-ink-60">No appointments.</li>}
              </ul>
            </Panel>
          </div>
          {crm && x.leads.length > 0 && (
            <Panel title="Leads">
              <ul className="space-y-2 text-[13px]">
                {x.leads.map((l) => <li key={l.id} className="flex justify-between gap-3"><Link className="link-hair truncate" href={`/admin/crm/leads/${l.id}`}>{l.interest ?? "Lead"}</Link><span className="text-ink-60">{l.stage}{l.value ? ` · ${formatMoney(l.value, "USD")}` : ""}</span></li>)}
              </ul>
            </Panel>
          )}
        </div>
        <aside className="space-y-6">
          <Panel title="Summary">
            <Dl rows={[
              ["Lifetime value", formatMoney(c.lifetimeValue.toString(), "USD")],
              ["Paid orders", String(c.orderCount)],
              ["Average order", c.orderCount ? formatMoney((Number(c.lifetimeValue) / c.orderCount).toFixed(2), "USD") : "—"],
              ["RFM segment", c.rfmSegment ? <Pill key="r" tone={c.rfmSegment === "champion" ? "success" : c.rfmSegment === "at_risk" ? "warn" : "neutral"}>{c.rfmSegment.replace("_", " ")}</Pill> : "—"],
              ["First order", x.firstOrderAt?.toISOString().slice(0, 10) ?? "—"],
              ["Last order", x.lastOrderAt?.toISOString().slice(0, 10) ?? "—"],
              ["Return rate", <span key="rr" data-testid="c360-return-rate">{pct(x.returnRate)}</span>],
              ["First-touch source", c.source ?? "—"],
              ["Account", c.passwordHash ? "Password" : c.emailVerifiedAt ? "Email link" : "Not claimed"],
              ["Newsletter", !newsletter ? "No" : newsletter.granted ? "Subscribed" : newsletter.type === "newsletter.pending" ? "Pending confirmation" : "Unsubscribed"],
              ["Client since", c.createdAt.toISOString().slice(0, 10)],
            ]} />
          </Panel>
          <Panel title="Preferences">
            <Dl rows={[["Sizes", prefs(x.sizes)], ["Colours", prefs(x.colours)], ["Materials", prefs(x.materials)], ["Categories", prefs(x.categories)]]} />
            <p className="mt-3 text-[12px] text-ink-60">From {x.units} {x.units === 1 ? "piece" : "pieces"} bought.</p>
          </Panel>
          <Panel title="Email engagement">
            <Dl rows={[["Campaigns received", String(x.email.sent)], ["Opened", `${x.email.opened} (${pct(x.email.openRate)})`], ["Clicked", `${x.email.clicked} (${pct(x.email.clickRate)})`], ["Marketing", c.acceptsMarketing ? "Accepts" : "Does not accept"]]} />
            {x.email.recent.length > 0 && (
              <ul className="mt-4 space-y-1 text-[13px]">
                {x.email.recent.map((e, i) => <li key={i} className="flex justify-between gap-2"><span className="truncate">{e.campaign.name}</span><span className="text-ink-60">{e.clicked ? "clicked" : e.opened ? "opened" : "sent"}</span></li>)}
              </ul>
            )}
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
          {can(staff.role, "privacy") && (
            <Panel title="Privacy requests">
              <PrivacyPanel id={c.id} email={c.email} erased={c.email.endsWith("@invalid.luxeecho")} />
            </Panel>
          )}
        </aside>
      </div>
    </div>
  );
}
