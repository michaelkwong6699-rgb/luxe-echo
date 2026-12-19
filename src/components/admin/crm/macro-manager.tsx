"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Panel, inputCls, labelCls } from "@/components/admin/ui";
import { adminFetch } from "@/components/admin/fetch";
import { Notice, useRunner } from "./shared";

type Macro = { id: string; name: string; body: string; setStatus: string };

export function MacroManager({ macros }: { macros: Macro[] }) {
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      {macros.map((m) => <MacroForm key={m.id} m={m} />)}
      <MacroForm m={{ id: "", name: "", body: "", setStatus: "" }} />
    </div>
  );
}

function MacroForm({ m }: { m: Macro }) {
  const router = useRouter();
  const [v, setV] = useState(m);
  const { busy, msg, run } = useRunner();
  const isNew = !m.id;
  return (
    <Panel title={isNew ? "New saved reply" : m.name}>
      <form className="space-y-3" onSubmit={async (e) => {
        e.preventDefault();
        const body = { name: v.name, body: v.body, setStatus: v.setStatus || null };
        const r = await run(() => adminFetch(isNew ? "/api/v1/admin/macros" : `/api/v1/admin/macros/${m.id}`, isNew ? "POST" : "PUT", body), "Saved.");
        if (r.ok) { if (isNew) setV(m); router.refresh(); }
      }}>
        <label className="block"><span className={labelCls}>Name</span><input className={inputCls} value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} data-testid={isNew ? "macro-new-name" : undefined} /></label>
        <label className="block"><span className={labelCls}>Text</span><textarea rows={6} className={`${inputCls} h-auto py-2`} value={v.body} onChange={(e) => setV({ ...v, body: e.target.value })} data-testid={isNew ? "macro-new-body" : undefined} /></label>
        <label className="block"><span className={labelCls}>After sending, set the ticket to</span>
          <select className={inputCls} value={v.setStatus} onChange={(e) => setV({ ...v, setStatus: e.target.value })}><option value="">Waiting on client (default)</option><option value="resolved">Resolved</option></select>
        </label>
        <div className="flex items-center gap-4">
          <Button size="sm" disabled={busy || v.name.trim().length < 2 || !v.body.trim()} data-testid={isNew ? "macro-new-save" : undefined}>{isNew ? "Add" : "Save"}</Button>
          {!isNew && <Button size="sm" type="button" variant="ghost" disabled={busy} onClick={async () => { if (!confirm(`Delete ${m.name}?`)) return; const r = await run(() => adminFetch(`/api/v1/admin/macros/${m.id}`, "DELETE")); if (r.ok) router.refresh(); }}>Delete</Button>}
          <Notice msg={msg} />
        </div>
      </form>
    </Panel>
  );
}
