"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Panel, inputCls, labelCls } from "@/components/admin/ui";
import { adminFetch } from "@/components/admin/fetch";
import type { RuleTree } from "@/modules/crm/rule-fields";
import { RuleBuilder } from "./rule-builder";
import { Notice, useRunner } from "./shared";

type Action =
  | { type: "send_email"; subject: string; heading: string; body: string; ctaLabel?: string | null; ctaUrl?: string | null; marketing: boolean }
  | { type: "add_tag"; tag: string }
  | { type: "create_ticket"; subject: string; priority: number }
  | { type: "add_to_segment"; segmentId: string };
export interface AutomationValues { name: string; trigger: string; conditions: RuleTree; actions: Action[]; delayMinutes: number; enabled: boolean }

const LABEL: Record<Action["type"], string> = { send_email: "Send an email", add_tag: "Add a tag", create_ticket: "Open a Client Care ticket", add_to_segment: "Add to a static segment" };
const UNITS = [["minutes", 1], ["hours", 60], ["days", 1440]] as const;

export function AutomationEditor({ id, initial, triggers, segments, categories }: {
  id?: string; initial: AutomationValues; triggers: { value: string; label: string }[]; segments: { id: string; name: string }[]; categories: { slug: string; name: string }[];
}) {
  const router = useRouter();
  const [v, setV] = useState(initial);
  const initialUnit = initial.delayMinutes && initial.delayMinutes % 1440 === 0 ? 1440 : initial.delayMinutes && initial.delayMinutes % 60 === 0 ? 60 : 1;
  const [unit, setUnit] = useState<number>(initialUnit);
  const { busy, msg, run } = useRunner();

  const newAction = (t: Action["type"]): Action =>
    t === "send_email" ? { type: t, subject: "", heading: "", body: "Dear {{first_name|client}},\n\n", ctaLabel: null, ctaUrl: null, marketing: true }
    : t === "add_tag" ? { type: t, tag: "" }
    : t === "create_ticket" ? { type: t, subject: "", priority: 3 }
    : { type: t, segmentId: segments[0]?.id ?? "" };
  const setAction = (i: number, a: Action) => setV({ ...v, actions: v.actions.map((x, j) => (j === i ? a : x)) });

  async function save() {
    const body = { ...v, actions: v.actions.map((a) => (a.type === "send_email" ? { ...a, ctaLabel: a.ctaLabel || null, ctaUrl: a.ctaUrl || null } : a)) };
    const res = await run(() => adminFetch<{ id: string }>(id ? `/api/v1/admin/automations/${id}` : "/api/v1/admin/automations", id ? "PUT" : "POST", body), "Saved.");
    if (res.ok) { if (!id) router.push(`/admin/crm/automations/${res.data!.id}`); else router.refresh(); }
  }

  return (
    <div className="space-y-8">
      <Panel title="When">
        <div className="grid gap-4 md:grid-cols-[1fr_1fr_auto]">
          <label><span className={labelCls}>Name</span><input className={inputCls} value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} data-testid="automation-name" /></label>
          <label><span className={labelCls}>Trigger</span>
            <select className={inputCls} value={v.trigger} onChange={(e) => setV({ ...v, trigger: e.target.value })} data-testid="automation-trigger">
              {triggers.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
            </select>
          </label>
          <div><span className={labelCls}>Wait before acting</span>
            <div className="flex gap-2">
              <input aria-label="Delay" type="number" min={0} className={`${inputCls} w-24`} value={v.delayMinutes / unit} onChange={(e) => setV({ ...v, delayMinutes: Math.max(0, Math.round(Number(e.target.value) * unit)) })} data-testid="automation-delay" />
              <select aria-label="Delay unit" className={`${inputCls} w-28`} value={unit} onChange={(e) => { const u = Number(e.target.value); setV({ ...v, delayMinutes: Math.round((v.delayMinutes / unit) * u) }); setUnit(u); }}>
                {UNITS.map(([l, m]) => <option key={l} value={m}>{l}</option>)}
              </select>
            </div>
          </div>
        </div>
      </Panel>
      <Panel title="If (checked when it runs)">
        <RuleBuilder value={v.conditions} onChange={(conditions) => setV({ ...v, conditions })} categories={categories} />
      </Panel>
      <Panel title="Then">
        <ol className="space-y-4">
          {v.actions.map((a, i) => (
            <li key={i} className="border border-line p-4" data-testid="automation-action">
              <div className="mb-3 flex items-center justify-between"><span className="label-caps">{i + 1}. {LABEL[a.type]}</span><button type="button" className="text-ink-60 hover:text-ink" aria-label="Remove action" onClick={() => setV({ ...v, actions: v.actions.filter((_, j) => j !== i) })}>×</button></div>
              <ActionFields a={a} set={(x) => setAction(i, x)} segments={segments} />
            </li>
          ))}
        </ol>
        <div className="mt-4 flex flex-wrap gap-2">
          {(Object.keys(LABEL) as Action["type"][]).map((t) => <button key={t} type="button" className="border border-line px-3 py-1 text-[12px] hover:border-ink disabled:opacity-40" disabled={v.actions.length >= 5 || (t === "add_to_segment" && !segments.length)} onClick={() => setV({ ...v, actions: [...v.actions, newAction(t)] })} data-testid={`add-action-${t}`}>+ {LABEL[t]}</button>)}
        </div>
      </Panel>
      <div className="flex flex-wrap items-center gap-6">
        <label className="flex items-center gap-2 text-[14px]"><input type="checkbox" checked={v.enabled} onChange={(e) => setV({ ...v, enabled: e.target.checked })} data-testid="automation-enabled" /> Enabled</label>
        <Button size="sm" onClick={save} disabled={busy || v.name.trim().length < 2 || !v.actions.length} data-testid="automation-save">{id ? "Save" : "Create automation"}</Button>
        {id && <Button size="sm" variant="ghost" disabled={busy} onClick={async () => { if (!confirm(`Delete ${v.name}? Its run history goes too.`)) return; const r = await run(() => adminFetch(`/api/v1/admin/automations/${id}`, "DELETE")); if (r.ok) router.push("/admin/crm/automations"); }}>Delete</Button>}
        <Notice msg={msg} testId="automation-msg" />
      </div>
    </div>
  );
}

function ActionFields({ a, set, segments }: { a: Action; set: (a: Action) => void; segments: { id: string; name: string }[] }) {
  switch (a.type) {
    case "send_email":
      return (
        <div className="grid gap-3 md:grid-cols-2">
          <label><span className={labelCls}>Subject</span><input className={inputCls} value={a.subject} onChange={(e) => set({ ...a, subject: e.target.value })} data-testid="action-subject" /></label>
          <label><span className={labelCls}>Heading</span><input className={inputCls} value={a.heading} onChange={(e) => set({ ...a, heading: e.target.value })} data-testid="action-heading" /></label>
          <label className="md:col-span-2"><span className={labelCls}>Message ({"{{first_name|client}}"} works here)</span><textarea rows={5} className={`${inputCls} h-auto py-2`} value={a.body} onChange={(e) => set({ ...a, body: e.target.value })} data-testid="action-body" /></label>
          <label><span className={labelCls}>Button label (optional)</span><input className={inputCls} value={a.ctaLabel ?? ""} onChange={(e) => set({ ...a, ctaLabel: e.target.value })} /></label>
          <label><span className={labelCls}>Button link</span><input className={inputCls} value={a.ctaUrl ?? ""} placeholder="/en/client-care" onChange={(e) => set({ ...a, ctaUrl: e.target.value })} /></label>
          <label className="flex items-center gap-2 text-[13px] md:col-span-2"><input type="checkbox" checked={a.marketing} onChange={(e) => set({ ...a, marketing: e.target.checked })} /> Marketing message (only to clients who accept marketing; includes an unsubscribe link). Untick for service messages about an order or appointment.</label>
        </div>
      );
    case "add_tag":
      return <input aria-label="Tag" className={`${inputCls} w-60`} value={a.tag} placeholder="vip" onChange={(e) => set({ ...a, tag: e.target.value })} data-testid="action-tag" />;
    case "create_ticket":
      return (
        <div className="grid gap-3 md:grid-cols-[1fr_160px]">
          <input aria-label="Ticket subject" className={inputCls} value={a.subject} onChange={(e) => set({ ...a, subject: e.target.value })} placeholder="Follow up with the client" />
          <select aria-label="Priority" className={inputCls} value={a.priority} onChange={(e) => set({ ...a, priority: Number(e.target.value) })}>
            {[[1, "Urgent"], [2, "High"], [3, "Normal"], [4, "Low"]].map(([n, l]) => <option key={n} value={n}>{l}</option>)}
          </select>
        </div>
      );
    case "add_to_segment":
      return (
        <select aria-label="Segment" className={`${inputCls} w-72`} value={a.segmentId} onChange={(e) => set({ ...a, segmentId: e.target.value })}>
          {segments.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
      );
  }
}
