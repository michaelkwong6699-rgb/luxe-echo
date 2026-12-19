"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Panel, inputCls, labelCls } from "@/components/admin/ui";
import { adminFetch } from "@/components/admin/fetch";
import { formatMoney } from "@/lib/currency";
import type { RuleTree } from "@/modules/crm/rule-fields";
import { RuleBuilder } from "./rule-builder";
import { Notice, errorText, useRunner } from "./shared";

interface Values { name: string; description: string; isDynamic: boolean; rules: RuleTree }
type Preview = { count: number; sample: { id: string; email: string; firstName: string | null; lastName: string | null; lifetimeValue: string; orderCount: number }[] };

export function SegmentEditor({ id, initial, categories }: { id?: string; initial: Values; categories: { slug: string; name: string }[] }) {
  const router = useRouter();
  const [v, setV] = useState(initial);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [previewErr, setPreviewErr] = useState<string | null>(null);
  const { busy, msg, run } = useRunner();
  const seq = useRef(0);

  // Live count as the rules change (debounced; the preview route is read-only).
  useEffect(() => {
    const n = ++seq.current;
    const t = setTimeout(async () => {
      const res = await adminFetch<Preview>("/api/v1/admin/segments/preview", "POST", { rules: v.rules });
      if (n !== seq.current) return;
      if (res.ok) { setPreview(res.data!); setPreviewErr(null); } else setPreviewErr(errorText(res, "Finish the conditions to see a count."));
    }, 400);
    return () => clearTimeout(t);
  }, [v.rules]);

  async function save() {
    const body = { ...v, description: v.description || null };
    const res = await run(() => adminFetch<{ id: string }>(id ? `/api/v1/admin/segments/${id}` : "/api/v1/admin/segments", id ? "PUT" : "POST", body), "Saved.");
    if (res.ok) { if (!id) router.push(`/admin/crm/segments/${res.data!.id}`); else router.refresh(); }
  }

  return (
    <div className="grid gap-8 lg:grid-cols-[1fr_340px]">
      <Panel title="Definition">
        <div className="grid gap-4 md:grid-cols-2">
          <label><span className={labelCls}>Name</span><input className={inputCls} value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} data-testid="segment-name" /></label>
          <label><span className={labelCls}>Description</span><input className={inputCls} value={v.description} onChange={(e) => setV({ ...v, description: e.target.value })} /></label>
        </div>
        <fieldset className="mt-5 flex flex-wrap gap-6 text-[14px]">
          <legend className={labelCls}>Type</legend>
          <label className="flex items-center gap-2"><input type="radio" checked={v.isDynamic} onChange={() => setV({ ...v, isDynamic: true })} /> Dynamic: recalculated nightly</label>
          <label className="flex items-center gap-2"><input type="radio" checked={!v.isDynamic} onChange={() => setV({ ...v, isDynamic: false })} data-testid="segment-static" /> Static: a snapshot you refresh by hand</label>
        </fieldset>
        <div className="mt-6"><RuleBuilder value={v.rules} onChange={(rules) => setV({ ...v, rules })} categories={categories} /></div>
        <div className="mt-6 flex flex-wrap items-center gap-4">
          <Button size="sm" onClick={save} disabled={busy || v.name.trim().length < 2} data-testid="segment-save">{id ? "Save" : "Create segment"}</Button>
          {id && <Button size="sm" variant="outline" disabled={busy} data-testid="segment-refresh" onClick={async () => { const r = await run(() => adminFetch<{ members: number }>(`/api/v1/admin/segments/${id}/refresh`, "POST"), v.isDynamic ? "Recalculated." : "Snapshot taken."); if (r.ok) router.refresh(); }}>{v.isDynamic ? "Recalculate now" : "Take a new snapshot"}</Button>}
          {id && <Button size="sm" variant="ghost" disabled={busy} onClick={async () => { if (!confirm(`Delete the segment ${v.name}?`)) return; const r = await run(() => adminFetch(`/api/v1/admin/segments/${id}`, "DELETE")); if (r.ok) router.push("/admin/crm/segments"); }}>Delete</Button>}
          <Notice msg={msg} testId="segment-msg" />
        </div>
      </Panel>
      <Panel title="Matches now">
        {previewErr ? <p className="text-[13px] text-ink-60">{previewErr}</p> : preview ? (
          <>
            <p className="display text-[36px] leading-none" data-testid="segment-preview-count">{preview.count}</p>
            <p className="mt-1 text-[13px] text-ink-60">{preview.count === 1 ? "client" : "clients"}{!v.isDynamic && id ? " (the stored snapshot changes only when you take a new one)" : ""}</p>
            <ul className="mt-5 space-y-2 text-[13px]">
              {preview.sample.map((c) => (
                <li key={c.id} className="flex justify-between gap-2"><span className="truncate">{[c.firstName, c.lastName].filter(Boolean).join(" ") || c.email}</span><span className="tabular-nums text-ink-60">{formatMoney(c.lifetimeValue, "USD")}</span></li>
              ))}
            </ul>
          </>
        ) : <p className="text-[13px] text-ink-60">Counting…</p>}
      </Panel>
    </div>
  );
}
