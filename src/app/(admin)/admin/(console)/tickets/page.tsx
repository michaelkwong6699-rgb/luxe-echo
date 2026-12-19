import Link from "next/link";
import { z } from "zod";
import { buttonVariants } from "@/components/ui/button";
import { PageHeader, Pagination, Pill, Table, inputCls } from "@/components/admin/ui";
import { NewTicket } from "@/components/admin/crm/ticket-new";
import { cn } from "@/lib/utils";
import { listTickets, PRIORITIES, ticketRef, TICKET_FILTERS } from "@/modules/crm/tickets";
import { ago } from "@/modules/crm/staff";
import { requireStaffPage } from "@/modules/staff/guard";

const query = z.object({
  filter: z.enum(TICKET_FILTERS).catch("open").default("open"),
  q: z.string().trim().max(100).optional().catch(undefined),
  page: z.coerce.number().int().min(1).max(10_000).catch(1).default(1),
});
const LABEL: Record<(typeof TICKET_FILTERS)[number], string> = { open: "Open", mine: "Mine", unassigned: "Unassigned", overdue: "Overdue", pending: "Waiting on client", resolved: "Resolved", all: "All" };
const PRIORITY_TONE = { 1: "danger", 2: "warn", 3: "neutral", 4: "neutral" } as const;

export default async function TicketsPage({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await requireStaffPage("tickets");
  const q = query.parse(await searchParams);
  const { rows, total } = await listTickets({ ...q, staffId: staff.id });
  const now = new Date();
  const href = (p: Partial<typeof q>) => `/admin/tickets?${new URLSearchParams({ filter: p.filter ?? q.filter, ...((p.q ?? q.q) && { q: p.q ?? q.q! }), page: String(p.page ?? 1) })}`;
  return (
    <div className="space-y-8">
      <PageHeader eyebrow="Client Care" title="Tickets" actions={<Link href="/admin/tickets/macros" className={buttonVariants({ variant: "outline", size: "sm" })}>Saved replies</Link>}>
        Response targets: urgent 1 hour, high 4 hours, normal 24 hours, low 48 hours.
      </PageHeader>
      <nav className="flex flex-wrap gap-x-5 gap-y-2 text-[14px]" aria-label="Ticket views">
        {TICKET_FILTERS.map((f) => <Link key={f} href={href({ filter: f })} aria-current={q.filter === f ? "page" : undefined} className={cn(q.filter === f ? "text-ink underline underline-offset-8" : "text-ink-60 hover:text-ink")} data-testid={`ticket-filter-${f}`}>{LABEL[f]}</Link>)}
      </nav>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <form className="flex gap-3" action="/admin/tickets">
          <input type="hidden" name="filter" value={q.filter} />
          <label className="w-80"><span className="sr-only">Search</span><input name="q" defaultValue={q.q} placeholder="T-1001, subject, name or email" className={inputCls} /></label>
          <button className={buttonVariants({ variant: "outline", size: "sm" })}>Search</button>
        </form>
        <NewTicket />
      </div>
      <Table>
        <thead><tr><th>Ticket</th><th>From</th><th>Priority</th><th>Status</th><th>Assignee</th><th>Due</th></tr></thead>
        <tbody>
          {rows.map((t) => {
            const overdue = t.status === "open" && t.slaDueAt && t.slaDueAt < now;
            return (
              <tr key={t.id} data-testid="ticket-row">
                <td>
                  <Link href={`/admin/tickets/${t.id}`} className="link-hair">{t.subject}</Link>
                  <span className="block text-[12px] text-ink-60">{ticketRef(t.number)} · {t.channel}{t.order && <> · {t.order.number}</>} · {t._count.messages} {t._count.messages === 1 ? "message" : "messages"}</span>
                </td>
                <td className="text-[13px]">{t.name ?? "—"}<span className="block text-ink-60">{t.email ?? t.phone}</span></td>
                <td><Pill tone={PRIORITY_TONE[t.priority as 1] ?? "neutral"}>{PRIORITIES[t.priority as 1]}</Pill></td>
                <td><Pill tone={t.status === "open" ? "info" : "neutral"}>{t.status}</Pill></td>
                <td className="text-[13px]">{t.assignee?.name ?? t.assignee?.email ?? <span className="text-ink-60">—</span>}</td>
                <td className={cn("text-[13px] tabular-nums", overdue ? "text-danger" : "text-ink-60")} data-testid="ticket-due">
                  {t.status === "open" && t.slaDueAt ? (overdue ? `${ago(t.slaDueAt, now)} overdue` : `in ${ago(now, t.slaDueAt)}`) : "—"}
                </td>
              </tr>
            );
          })}
          {!rows.length && <tr><td colSpan={6} className="py-10 text-center text-ink-60">Nothing here.</td></tr>}
        </tbody>
      </Table>
      <Pagination page={q.page} pages={Math.ceil(total / 30)} href={(p) => href({ page: p })} />
    </div>
  );
}
