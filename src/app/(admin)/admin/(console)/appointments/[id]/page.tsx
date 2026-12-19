import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { Dl, PageHeader, Panel, Pill } from "@/components/admin/ui";
import { AppointmentActions } from "@/components/admin/crm/appointment-actions";
import { formatMoney } from "@/lib/currency";
import { db } from "@/lib/db";
import { can } from "@/lib/rbac";
import { getAvailability, TOPIC_LABELS } from "@/modules/crm/appointments";
import { activeStaff } from "@/modules/crm/staff";
import { formatWhen } from "@/modules/crm/time";
import { requireStaffPage } from "@/modules/staff/guard";

export default async function AppointmentPage({ params }: { params: Promise<{ id: string }> }) {
  const me = await requireStaffPage("appointments");
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const a = await db.appointment.findUnique({ where: { id }, include: { staff: { select: { name: true } }, customer: { select: { id: true, orderCount: true, lifetimeValue: true, rfmSegment: true, tags: true } } } });
  if (!a) notFound();
  const [house, staff, lead] = await Promise.all([getAvailability(), activeStaff(), db.lead.findFirst({ where: { email: a.email }, orderBy: { createdAt: "desc" }, select: { id: true, stage: true } })]);
  return (
    <div className="space-y-8">
      <PageHeader eyebrow="Appointment" title={a.name} actions={<Link href="/admin/appointments" className="link-hair text-[13px]">All appointments</Link>}>
        <Pill tone={a.status === "confirmed" ? "success" : a.status === "requested" ? "warn" : "neutral"} testId="appointment-status">{a.status.replace("_", " ")}</Pill> {formatWhen(a.startsAt, house.timeZone)}
      </PageHeader>
      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_340px]">
        <AppointmentActions
          id={a.id}
          status={a.status}
          past={a.startsAt.getTime() <= Date.now()}
          startsAt={a.startsAt.toISOString()}
          houseZone={house.timeZone}
          staff={staff}
          initial={{ staffId: a.staffId ?? "", meetingUrl: a.meetingUrl ?? "", notes: a.notes ?? "" }}
          canLead={can(me.role, "crm")}
          leadId={lead?.id ?? null}
        />
        <aside className="space-y-6">
          <Panel title="Details">
            <Dl rows={[
              ["Topic", TOPIC_LABELS[a.topic as keyof typeof TOPIC_LABELS] ?? a.topic],
              ["Length", `${a.durationMin} minutes`],
              ["Client's time", formatWhen(a.startsAt, a.timeZone)],
              ["Email", a.email],
              ["Phone", a.phone ?? "—"],
              ["Language", a.locale],
              ["With", a.staff?.name ?? "—"],
              ["Video link", a.meetingUrl ? <a key="m" href={a.meetingUrl} className="link-hair" target="_blank" rel="noreferrer">Open</a> : "In person or by phone"],
              ["Requested", a.createdAt.toISOString().slice(0, 16).replace("T", " ")],
            ]} />
          </Panel>
          <Panel title="Client">
            {a.customer ? (
              <Dl rows={[
                ["Account", can(me.role, "customers") ? <Link key="c" className="link-hair" href={`/admin/customers/${a.customer.id}`}>View client</Link> : "Yes"],
                ["Orders", a.customer.orderCount],
                ["Lifetime value", formatMoney(a.customer.lifetimeValue.toFixed(2), "USD")],
                ["RFM", a.customer.rfmSegment?.replace("_", " ") ?? "—"],
                ["Tags", a.customer.tags.join(", ") || "—"],
              ]} />
            ) : <p className="text-[14px] text-ink-60">No account yet.</p>}
          </Panel>
        </aside>
      </div>
    </div>
  );
}
