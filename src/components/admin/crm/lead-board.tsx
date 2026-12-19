"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Panel, inputCls, labelCls } from "@/components/admin/ui";
import { adminFetch } from "@/components/admin/fetch";
import { formatMoney } from "@/lib/currency";
import { cn } from "@/lib/utils";
import { Notice, staffLabel, useRunner } from "./shared";

export interface BoardLead { id: string; name: string; interest: string | null; value: string | null; owner: string | null; inStage: string; activities: number; source: string }
export interface BoardColumn { stage: string; label: string; total: number; leads: BoardLead[] }
type Staff = { id: string; name: string | null; email: string };

const STAGES = ["new", "contacted", "qualified", "quoted", "won", "lost"];
const SOURCES = ["appointment", "client_care", "referral", "event", "website", "other"];

/** Six-stage kanban. Drag a card to another column, or use its stage menu (keyboard and touch). */
export function LeadBoard({ columns: initial, staff }: { columns: BoardColumn[]; staff: Staff[] }) {
  const router = useRouter();
  const [columns, setColumns] = useState(initial);
  const [dragging, setDragging] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const { msg, setMsg, run, busy } = useRunner();
  // Fresh server data (after a refresh) replaces the local, optimistic copy.
  useEffect(() => setColumns(initial), [initial]);

  async function move(id: string, stage: string) {
    const from = columns.find((c) => c.leads.some((l) => l.id === id));
    if (!from || from.stage === stage) return;
    const lead = from.leads.find((l) => l.id === id)!;
    const previous = columns;
    // Optimistic: move the card now, put it back if the server refuses.
    setColumns(columns.map((c) => {
      const val = Number(lead.value ?? 0);
      if (c.stage === from.stage) return { ...c, total: c.total - val, leads: c.leads.filter((l) => l.id !== id) };
      if (c.stage === stage) return { ...c, total: c.total + val, leads: [...c.leads, { ...lead, inStage: "0m" }] };
      return c;
    }));
    const res = await adminFetch(`/api/v1/admin/leads/${id}/move`, "POST", { stage });
    if (!res.ok) {
      setColumns(previous);
      setMsg({ tone: "err", text: res.error?.message ?? "Could not move the lead." });
    } else router.refresh();
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-4">
        <Button size="sm" variant="outline" onClick={() => setAdding((v) => !v)} data-testid="lead-add-toggle">{adding ? "Close" : "Add a lead"}</Button>
        <Notice msg={msg} />
      </div>
      {adding && <NewLead staff={staff} busy={busy} onCreate={async (v) => {
        const res = await run(() => adminFetch<{ id: string }>("/api/v1/admin/leads", "POST", v), "Lead added.");
        if (res.ok) { setAdding(false); router.refresh(); }
      }} />}
      <div className="-mx-1 flex gap-3 overflow-x-auto px-1 pb-3" data-testid="lead-board">
        {columns.map((c) => (
          <section
            key={c.stage}
            aria-label={c.label}
            data-testid={`lead-col-${c.stage}`}
            onDragEnter={(e) => { e.preventDefault(); setOver(c.stage); }}
            onDragOver={(e) => { e.preventDefault(); e.dataTransfer.dropEffect = "move"; if (over !== c.stage) setOver(c.stage); }}
            onDragLeave={() => setOver((o) => (o === c.stage ? null : o))}
            onDrop={(e) => { e.preventDefault(); setOver(null); const id = e.dataTransfer.getData("text/plain"); if (id) void move(id, c.stage); }}
            className={cn("min-h-64 w-60 shrink-0 border border-line bg-paper p-3 transition-colors", over === c.stage && dragging && "border-ink bg-ink/[0.03]")}
          >
            <header className="mb-3 flex items-baseline justify-between gap-2">
              <h2 className="label-caps">{c.label} <span className="text-ink-60">{c.leads.length}</span></h2>
              <span className="text-[12px] tabular-nums text-ink-60">{formatMoney(c.total.toFixed(2), "USD")}</span>
            </header>
            <ul className="space-y-2">
              {c.leads.map((l) => (
                <li
                  key={l.id}
                  draggable
                  onDragStart={(e) => { e.dataTransfer.setData("text/plain", l.id); e.dataTransfer.effectAllowed = "move"; setDragging(l.id); }}
                  onDragEnd={() => setDragging(null)}
                  data-testid="lead-card"
                  className={cn("cursor-grab border border-line bg-paper p-3 text-[13px] active:cursor-grabbing", dragging === l.id && "opacity-40")}
                >
                  <Link href={`/admin/crm/leads/${l.id}`} draggable={false} className="link-hair font-medium">{l.name}</Link>
                  {l.interest && <p className="mt-1 line-clamp-2 text-ink-60">{l.interest}</p>}
                  <p className="mt-2 flex flex-wrap justify-between gap-x-2 text-[12px] text-ink-60">
                    <span className="tabular-nums">{l.value ? formatMoney(l.value, "USD") : "No estimate"}</span>
                    <span title="Time in this stage">{l.inStage} in stage</span>
                  </p>
                  <p className="mt-1 text-[12px] text-ink-60">{l.owner ?? "Unassigned"} · {l.activities} {l.activities === 1 ? "activity" : "activities"}</p>
                  <label className="mt-2 block">
                    <span className="sr-only">Stage for {l.name}</span>
                    <select className="h-7 w-full border border-line bg-paper px-1 text-[12px]" value={c.stage} onChange={(e) => void move(l.id, e.target.value)} data-testid="lead-stage-select">
                      {columns.map((o) => <option key={o.stage} value={o.stage}>{o.label}</option>)}
                    </select>
                  </label>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}

export interface LeadValues { name: string; email: string; phone: string; interest: string; source: string; value: string; ownerId: string; notes: string }
export const emptyLead: LeadValues = { name: "", email: "", phone: "", interest: "", source: "website", value: "", ownerId: "", notes: "" };

export function LeadFields({ v, set, staff }: { v: LeadValues; set: (v: LeadValues) => void; staff: Staff[] }) {
  const f = (k: keyof LeadValues) => ({ value: v[k], onChange: (e: { target: { value: string } }) => set({ ...v, [k]: e.target.value }), className: inputCls });
  return (
    <div className="grid gap-4 md:grid-cols-2">
      <label><span className={labelCls}>Name</span><input {...f("name")} data-testid="lead-name" required /></label>
      <label><span className={labelCls}>Email</span><input type="email" {...f("email")} data-testid="lead-email" /></label>
      <label><span className={labelCls}>Phone</span><input {...f("phone")} /></label>
      <label><span className={labelCls}>Estimated value (USD)</span><input inputMode="decimal" {...f("value")} data-testid="lead-value" /></label>
      <label className="md:col-span-2"><span className={labelCls}>Interest</span><input {...f("interest")} placeholder="Made-to-order tote in cognac" /></label>
      <label><span className={labelCls}>Source</span><select {...f("source")}>{SOURCES.map((s) => <option key={s} value={s}>{s.replace("_", " ")}</option>)}</select></label>
      <label><span className={labelCls}>Owner</span><select {...f("ownerId")}><option value="">Me</option>{staff.map((s) => <option key={s.id} value={s.id}>{staffLabel(s)}</option>)}</select></label>
      <label className="md:col-span-2"><span className={labelCls}>Notes</span><textarea rows={3} {...f("notes")} className={`${inputCls} h-auto py-2`} /></label>
    </div>
  );
}

export const leadPayload = (v: LeadValues) => ({ ...v, email: v.email || null, phone: v.phone || null, interest: v.interest || null, value: v.value || null, ownerId: v.ownerId || null, notes: v.notes || null });

function NewLead({ staff, busy, onCreate }: { staff: Staff[]; busy: boolean; onCreate: (v: ReturnType<typeof leadPayload>) => void }) {
  const [v, setV] = useState(emptyLead);
  return (
    <Panel title="New lead">
      <form onSubmit={(e) => { e.preventDefault(); onCreate(leadPayload(v)); }}>
        <LeadFields v={v} set={setV} staff={staff} />
        <Button size="sm" className="mt-5" disabled={busy || !v.name.trim()} data-testid="lead-create">Add lead</Button>
      </form>
    </Panel>
  );
}

export { STAGES };
