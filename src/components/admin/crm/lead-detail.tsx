"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Panel, inputCls } from "@/components/admin/ui";
import { adminFetch } from "@/components/admin/fetch";
import { LeadFields, leadPayload, type LeadValues } from "./lead-board";
import { Notice, useRunner } from "./shared";

type Staff = { id: string; name: string | null; email: string };
type Activity = { id: string; type: string; body: string | null; by: string | null; at: string };
const STAGES = [["new", "New"], ["contacted", "Contacted"], ["qualified", "Qualified"], ["quoted", "Quoted"], ["won", "Won"], ["lost", "Lost"]] as const;
const TYPES = [["call", "Call"], ["email", "Email"], ["whatsapp", "WhatsApp"], ["meeting", "Meeting"], ["note", "Note"]] as const;

export function LeadDetail({ id, stage, initial, staff, activities }: { id: string; stage: string; initial: LeadValues; staff: Staff[]; activities: Activity[] }) {
  const router = useRouter();
  const [v, setV] = useState(initial);
  const [type, setType] = useState("call");
  const [body, setBody] = useState("");
  const save = useRunner();
  const act = useRunner();

  return (
    <div className="space-y-8">
      <Panel title="Activity" actions={
        <label className="flex items-center gap-2 text-[13px]"><span className="text-ink-60">Stage</span>
          <select className={`${inputCls} h-8 w-36`} defaultValue={stage} data-testid="lead-detail-stage" onChange={async (e) => { const r = await act.run(() => adminFetch(`/api/v1/admin/leads/${id}/move`, "POST", { stage: e.target.value }), "Stage updated."); if (r.ok) router.refresh(); }}>
            {STAGES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
        </label>
      }>
        <form className="space-y-3" onSubmit={async (e) => {
          e.preventDefault();
          const r = await act.run(() => adminFetch(`/api/v1/admin/leads/${id}/activities`, "POST", { type, body }), "Logged.");
          if (r.ok) { setBody(""); router.refresh(); }
        }}>
          <div className="flex gap-2" role="radiogroup" aria-label="Activity type">
            {TYPES.map(([k, l]) => (
              <button key={k} type="button" role="radio" aria-checked={type === k} onClick={() => setType(k)} className={`border px-3 py-1 text-[12px] ${type === k ? "border-ink" : "border-line text-ink-60"}`}>{l}</button>
            ))}
          </div>
          <textarea className={`${inputCls} h-auto py-2`} rows={3} value={body} onChange={(e) => setBody(e.target.value)} placeholder="What was said or agreed" data-testid="lead-activity-body" aria-label="Activity" />
          <div className="flex items-center gap-4"><Button size="sm" disabled={act.busy || !body.trim()} data-testid="lead-activity-add">Log activity</Button><Notice msg={act.msg} /></div>
        </form>
        <ol className="mt-6 space-y-4 border-l border-line pl-5" data-testid="lead-timeline">
          {activities.map((a) => (
            <li key={a.id} className="text-[14px]">
              <p className="text-[12px] text-ink-60"><span className="label-caps text-ink">{a.type}</span> · {a.by ?? "Staff"} · {new Date(a.at).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })}</p>
              {a.body && <p className="mt-1 whitespace-pre-line">{a.body}</p>}
            </li>
          ))}
          {!activities.length && <li className="text-[14px] text-ink-60">Nothing logged yet.</li>}
        </ol>
      </Panel>
      <Panel title="Details">
        <form onSubmit={async (e) => { e.preventDefault(); const r = await save.run(() => adminFetch(`/api/v1/admin/leads/${id}`, "PUT", leadPayload(v)), "Saved."); if (r.ok) router.refresh(); }}>
          <LeadFields v={v} set={setV} staff={staff} />
          <div className="mt-5 flex items-center gap-4">
            <Button size="sm" disabled={save.busy}>Save</Button>
            <Button size="sm" type="button" variant="ghost" onClick={async () => {
              if (!confirm(`Delete the lead for ${v.name}? Its activity log goes too.`)) return;
              const r = await save.run(() => adminFetch(`/api/v1/admin/leads/${id}`, "DELETE"));
              if (r.ok) router.push("/admin/crm/leads");
            }}>Delete lead</Button>
            <Notice msg={save.msg} />
          </div>
        </form>
      </Panel>
    </div>
  );
}
