import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { Dl, PageHeader, Panel, Pill, StatusPill } from "@/components/admin/ui";
import { TicketWorkspace } from "@/components/admin/crm/ticket-workspace";
import { formatMoney } from "@/lib/currency";
import { db } from "@/lib/db";
import { can } from "@/lib/rbac";
import { getTicketForAdmin, PRIORITIES, ticketRef } from "@/modules/crm/tickets";
import { activeStaff } from "@/modules/crm/staff";
import { requireStaffPage } from "@/modules/staff/guard";

export default async function TicketPage({ params }: { params: Promise<{ id: string }> }) {
  const me = await requireStaffPage("tickets");
  const { id } = await params;
  if (!z.uuid().safeParse(id).success || !(await db.ticket.count({ where: { id } }))) notFound();
  const [t, staff, macros] = await Promise.all([getTicketForAdmin(id), activeStaff(), db.ticketMacro.findMany({ orderBy: { name: "asc" } })]);
  const orders = can(me.role, "orders.read");
  const customers = can(me.role, "customers");
  const firstName = t.customer?.firstName ?? t.name?.split(" ")[0] ?? null;
  return (
    <div className="space-y-8">
      <PageHeader eyebrow={`${ticketRef(t.number)} · ${t.channel}`} title={t.subject} actions={<Link href="/admin/tickets" className="link-hair text-[13px]">All tickets</Link>}>
        <Pill tone={t.status === "open" ? "info" : "neutral"} testId="ticket-status">{t.status}</Pill> <Pill tone={t.priority <= 2 ? "warn" : "neutral"}>{PRIORITIES[t.priority as 1]}</Pill>
        {t.escalationLevel > 0 && <> <Pill tone="danger">escalated</Pill></>}
        {t.status === "open" && t.slaDueAt && <> · reply due {t.slaDueAt.toISOString().slice(0, 16).replace("T", " ")} UTC</>}
      </PageHeader>
      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_340px]">
        <TicketWorkspace
          id={t.id}
          status={t.status}
          channel={t.channel}
          canEmail={!!t.email}
          macros={macros.map((m) => ({ id: m.id, name: m.name, body: m.body, setStatus: m.setStatus }))}
          context={{ firstName, orderNumber: t.order?.number ?? null, ref: ticketRef(t.number) }}
          messages={t.messages.map((m) => ({ id: m.id, authorType: m.authorType, author: m.authorType === "customer" ? (t.name ?? t.email ?? "Client") : m.authorId ? (t.staffNames[m.authorId] ?? "Staff") : "System", body: m.body, delivery: m.delivery, at: m.createdAt.toISOString() }))}
          staff={staff}
          initial={{ status: t.status, priority: t.priority, assigneeId: t.assigneeId ?? "", orderNumber: t.order?.number ?? "", tags: t.tags }}
        />
        <aside className="space-y-6">
          <Panel title="Client">
            <Dl rows={[
              ["Name", t.name ?? "—"],
              ["Email", t.email ?? "—"],
              ["Phone", t.phone ?? "—"],
              ...(t.customer ? [
                ["Account", customers ? <Link key="c" href={`/admin/customers/${t.customer.id}`} className="link-hair">View client</Link> : "Yes"],
                ["Orders", t.customer.orderCount],
                ["Lifetime value", formatMoney(t.customer.lifetimeValue.toFixed(2), "USD")],
                ["RFM", t.customer.rfmSegment?.replace("_", " ") ?? "—"],
                ["Tags", t.customer.tags.join(", ") || "—"],
              ] as [string, React.ReactNode][] : [["Account", "No account"] as [string, React.ReactNode]]),
            ]} />
          </Panel>
          {t.order && (
            <Panel title={`Order ${t.order.number}`}>
              <Dl rows={[
                ["Status", <StatusPill key="s" status={t.order.status} />],
                ["Total", formatMoney(t.order.grandTotal.toFixed(2), t.order.currency)],
                ["Placed", t.order.createdAt.toISOString().slice(0, 10)],
                ["Tracking", t.order.trackingNumber ? `${t.order.carrier ?? ""} ${t.order.trackingNumber}` : "—"],
                ["Quality check", t.order.qcPhotoStatus ?? "—"],
              ]} />
              <ul className="mt-4 space-y-1 text-[13px] text-ink-60">{t.order.items.map((i, n) => <li key={n}>{i.quantity} × {i.title}{i.variantName ? `, ${i.variantName}` : ""}</li>)}</ul>
              {orders && <Link href={`/admin/orders/${t.order.id}`} className="link-hair mt-4 inline-block text-[13px]">Open order</Link>}
            </Panel>
          )}
          {t.recentOrders.length > 0 && (
            <Panel title="Recent orders">
              <ul className="space-y-2 text-[13px]" data-testid="ticket-recent-orders">
                {t.recentOrders.map((o) => (
                  <li key={o.id} className="flex justify-between gap-2">
                    {orders ? <Link className="link-hair tabular-nums" href={`/admin/orders/${o.id}`}>{o.number}</Link> : <span className="tabular-nums">{o.number}</span>}
                    <span className="text-ink-60">{o.status.replace(/_/g, " ")}</span>
                    <span className="tabular-nums">{formatMoney(o.grandTotal.toFixed(2), o.currency)}</span>
                  </li>
                ))}
              </ul>
            </Panel>
          )}
        </aside>
      </div>
    </div>
  );
}
