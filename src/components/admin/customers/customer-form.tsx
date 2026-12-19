"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Panel, inputCls, labelCls } from "@/components/admin/ui";
import { adminFetch } from "@/components/admin/fetch";

export interface CustomerValues { firstName: string; lastName: string; phone: string; locale: string; currency: string; tags: string[]; notes: string }

export function CustomerForm({ id, initial }: { id: string; initial: CustomerValues }) {
  const router = useRouter();
  const [v, setV] = useState(initial);
  const [tagInput, setTagInput] = useState("");
  const [msg, setMsg] = useState<{ tone: "ok" | "err"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const field = (k: "firstName" | "lastName" | "phone") => ({ value: v[k], onChange: (e: { target: { value: string } }) => setV({ ...v, [k]: e.target.value }), className: inputCls });
  const addTag = () => {
    const t = tagInput.trim().toLowerCase();
    if (t && !v.tags.includes(t)) setV({ ...v, tags: [...v.tags, t] });
    setTagInput("");
  };

  async function save() {
    setBusy(true);
    const res = await adminFetch(`/api/v1/admin/customers/${id}`, "PATCH", v);
    setBusy(false);
    if (!res.ok) return setMsg({ tone: "err", text: res.error?.fields ? Object.values(res.error.fields).flat()[0]! : (res.error?.message ?? "Save failed.") });
    setMsg({ tone: "ok", text: "Saved." });
    router.refresh();
  }

  return (
    <Panel title="Profile">
      <div className="grid gap-4 md:grid-cols-2">
        <label><span className={labelCls}>First name</span><input {...field("firstName")} /></label>
        <label><span className={labelCls}>Last name</span><input {...field("lastName")} /></label>
        <label><span className={labelCls}>Phone</span><input {...field("phone")} /></label>
        <div className="grid grid-cols-2 gap-4">
          <label><span className={labelCls}>Language</span>
            <select className={inputCls} value={v.locale} onChange={(e) => setV({ ...v, locale: e.target.value })}>{["en", "de", "fr", "es", "it", "nl"].map((l) => <option key={l}>{l}</option>)}</select>
          </label>
          <label><span className={labelCls}>Currency</span>
            <select className={inputCls} value={v.currency} onChange={(e) => setV({ ...v, currency: e.target.value })}>{["USD", "EUR", "GBP", "CHF"].map((c) => <option key={c}>{c}</option>)}</select>
          </label>
        </div>
      </div>
      <div className="mt-5">
        <span className={labelCls}>Tags</span>
        <div className="flex flex-wrap items-center gap-2">
          {v.tags.map((t) => (
            <button key={t} type="button" className="border border-line px-2 py-0.5 text-[12px] hover:border-ink" onClick={() => setV({ ...v, tags: v.tags.filter((x) => x !== t) })} aria-label={`Remove tag ${t}`}>{t} ×</button>
          ))}
          <input aria-label="Add a tag" className={`${inputCls} h-8 w-40`} value={tagInput} onChange={(e) => setTagInput(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addTag(); } }} placeholder="Add tag, Enter" data-testid="customer-tag-input" />
        </div>
      </div>
      <label className="mt-5 block"><span className={labelCls}>Internal notes (never shown to the client)</span>
        <textarea className={`${inputCls} h-auto py-2`} rows={4} value={v.notes} onChange={(e) => setV({ ...v, notes: e.target.value })} data-testid="customer-notes" />
      </label>
      <div className="mt-5 flex items-center gap-4">
        <Button size="sm" disabled={busy} onClick={save} data-testid="customer-save">Save</Button>
        {msg && <p role="status" data-testid="customer-message" className={msg.tone === "ok" ? "text-[13px] text-success" : "text-[13px] text-danger"}>{msg.text}</p>}
      </div>
    </Panel>
  );
}
