"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Panel, inputCls, labelCls } from "@/components/admin/ui";
import { adminFetch } from "@/components/admin/fetch";
import { Notice, staffLabel, useRunner } from "./shared";

type Staff = { id: string; name: string | null; email: string };
interface Props {
  id: string; status: string; past: boolean; startsAt: string; houseZone: string; staff: Staff[];
  initial: { staffId: string; meetingUrl: string; notes: string }; canLead: boolean; leadId: string | null;
}

const slotLabel = (iso: string, tz: string) => new Intl.DateTimeFormat("en-GB", { timeZone: tz, weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(new Date(iso));

export function AppointmentActions({ id, status, past, startsAt, houseZone, staff, initial, canLead, leadId }: Props) {
  const router = useRouter();
  const [v, setV] = useState(initial);
  const [slots, setSlots] = useState<string[] | null>(null);
  const [slot, setSlot] = useState("");
  const { busy, msg, run } = useRunner();
  const active = status === "requested" || status === "confirmed";
  const act = async (body: Record<string, unknown>, ok: string) => {
    const r = await run(() => adminFetch<{ leadId?: string }>(`/api/v1/admin/appointments/${id}`, "POST", body), ok);
    if (r.ok) router.refresh();
    return r;
  };

  useEffect(() => {
    if (!active) return;
    void adminFetch<{ slots: string[] }>(`/api/v1/admin/appointments/slots?days=21&exclude=${id}`).then((r) => setSlots(r.ok ? r.data!.slots : []));
  }, [active, id]);

  return (
    <div className="space-y-8">
      <Notice msg={msg} testId="appointment-msg" />
      {active && (
        <Panel title={status === "requested" ? "Confirm" : "Confirmed"}>
          <div className="grid gap-4 md:grid-cols-2">
            <label><span className={labelCls}>With</span>
              <select className={inputCls} value={v.staffId} onChange={(e) => setV({ ...v, staffId: e.target.value })} data-testid="appointment-staff">
                <option value="">Me</option>
                {staff.map((s) => <option key={s.id} value={s.id}>{staffLabel(s)}</option>)}
              </select>
            </label>
            <label><span className={labelCls}>Video link (optional, https://)</span><input className={inputCls} value={v.meetingUrl} onChange={(e) => setV({ ...v, meetingUrl: e.target.value })} data-testid="appointment-meeting" /></label>
          </div>
          <div className="mt-5 flex flex-wrap items-center gap-4">
            <Button size="sm" disabled={busy} data-testid="appointment-confirm" onClick={() => act({ action: "confirm", staffId: v.staffId || null, meetingUrl: v.meetingUrl || null }, status === "requested" ? "Confirmed. The client has been sent a calendar invitation." : "Updated invitation sent.")}>
              {status === "requested" ? "Confirm and send invitation" : "Save and resend invitation"}
            </Button>
            <Button size="sm" variant="ghost" disabled={busy} data-testid="appointment-cancel" onClick={async () => { if (confirm("Cancel this appointment? The client is emailed a cancellation.")) await act({ action: "cancel" }, "Cancelled. The client has been told."); }}>Cancel appointment</Button>
          </div>
        </Panel>
      )}
      {active && !past && (
        <Panel title="Move">
          <div className="flex flex-wrap items-end gap-3">
            <label className="min-w-64"><span className={labelCls}>New time ({houseZone})</span>
              <select className={inputCls} value={slot} onChange={(e) => setSlot(e.target.value)} data-testid="appointment-slot">
                <option value="">{slots === null ? "Loading…" : slots.length ? "Choose a free slot" : "No free slots"}</option>
                {slots?.map((s) => <option key={s} value={s}>{slotLabel(s, houseZone)}</option>)}
              </select>
            </label>
            <Button size="sm" variant="outline" disabled={busy || !slot} data-testid="appointment-move" onClick={async () => { const r = await act({ action: "reschedule", startsAt: slot }, "Moved. The client has been sent the new time."); if (r.ok) setSlot(""); }}>Move</Button>
          </div>
          <p className="mt-3 text-[12px] text-ink-60">Currently {slotLabel(startsAt, houseZone)}.</p>
        </Panel>
      )}
      {status === "confirmed" && past && (
        <Panel title="Outcome">
          <div className="flex flex-wrap gap-3">
            <Button size="sm" disabled={busy} data-testid="appointment-completed" onClick={() => act({ action: "outcome", outcome: "completed", notes: v.notes || null }, "Marked completed.")}>Completed</Button>
            <Button size="sm" variant="outline" disabled={busy} onClick={() => act({ action: "outcome", outcome: "no_show", notes: v.notes || null }, "Marked as no-show.")}>Client did not attend</Button>
          </div>
        </Panel>
      )}
      <Panel title="Notes">
        <textarea aria-label="Notes" rows={5} className={`${inputCls} h-auto py-2`} value={v.notes} onChange={(e) => setV({ ...v, notes: e.target.value })} data-testid="appointment-notes" />
        <div className="mt-4 flex flex-wrap items-center gap-4">
          <Button size="sm" variant="outline" disabled={busy} onClick={() => act({ action: "notes", notes: v.notes.trim() || null }, "Notes saved.")}>Save notes</Button>
          {canLead && (leadId
            ? <Link href={`/admin/crm/leads/${leadId}`} className="link-hair text-[13px]">Open this client&apos;s lead</Link>
            : <Button size="sm" variant="ghost" disabled={busy} data-testid="appointment-lead" onClick={async () => { const r = await act({ action: "lead" }, "Lead created."); if (r.ok && r.data?.leadId) router.push(`/admin/crm/leads/${r.data.leadId}`); }}>Create a lead</Button>)}
        </div>
      </Panel>
    </div>
  );
}
