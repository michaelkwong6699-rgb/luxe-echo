import Link from "next/link";
import { z } from "zod";
import { buttonVariants } from "@/components/ui/button";
import { PageHeader, Pill, Table } from "@/components/admin/ui";
import { cn } from "@/lib/utils";
import { APPOINTMENT_FILTERS, getAvailability, listAppointments, TOPIC_LABELS } from "@/modules/crm/appointments";
import { formatWhen } from "@/modules/crm/time";
import { requireStaffPage } from "@/modules/staff/guard";

const LABEL: Record<(typeof APPOINTMENT_FILTERS)[number], string> = { upcoming: "Upcoming", requested: "To confirm", today: "Today", past: "Past", cancelled: "Cancelled" };
const TONE = { requested: "warn", confirmed: "success", completed: "info", no_show: "danger", cancelled: "neutral" } as const;

export default async function AppointmentsPage({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  await requireStaffPage("appointments");
  const filter = z.enum(APPOINTMENT_FILTERS).catch("upcoming").parse((await searchParams).filter ?? "upcoming");
  const [rows, a] = await Promise.all([listAppointments(filter), getAvailability()]);
  return (
    <div className="space-y-8">
      <PageHeader eyebrow="Client Care" title="Appointments" actions={<Link href="/admin/appointments/availability" className={buttonVariants({ variant: "outline", size: "sm" })}>Opening hours</Link>}>
        Times in {a.timeZone}. Clients choose a slot; you confirm it and they receive a calendar invitation.
      </PageHeader>
      <nav className="flex flex-wrap gap-x-5 gap-y-2 text-[14px]" aria-label="Appointment views">
        {APPOINTMENT_FILTERS.map((f) => <Link key={f} href={`/admin/appointments?filter=${f}`} aria-current={filter === f ? "page" : undefined} className={cn(filter === f ? "text-ink underline underline-offset-8" : "text-ink-60 hover:text-ink")}>{LABEL[f]}</Link>)}
      </nav>
      <Table>
        <thead><tr><th>When</th><th>Client</th><th>Topic</th><th>Status</th><th>With</th></tr></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id} data-testid="appointment-row">
              <td><Link className="link-hair" href={`/admin/appointments/${r.id}`}>{formatWhen(r.startsAt, a.timeZone)}</Link></td>
              <td className="text-[13px]">{r.name}<span className="block text-ink-60">{r.email}{r.customer ? ` · ${r.customer.orderCount} orders` : ""}</span></td>
              <td className="text-[13px]">{TOPIC_LABELS[r.topic as keyof typeof TOPIC_LABELS] ?? r.topic}</td>
              <td><Pill tone={TONE[r.status as keyof typeof TONE] ?? "neutral"}>{r.status.replace("_", " ")}</Pill></td>
              <td className="text-[13px]">{r.staff?.name ?? <span className="text-ink-60">—</span>}</td>
            </tr>
          ))}
          {!rows.length && <tr><td colSpan={5} className="py-10 text-center text-ink-60">No appointments.</td></tr>}
        </tbody>
      </Table>
    </div>
  );
}
