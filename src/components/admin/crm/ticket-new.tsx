"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Panel, inputCls, labelCls } from "@/components/admin/ui";
import { adminFetch } from "@/components/admin/fetch";
import { Notice, useRunner } from "./shared";

/** Log a conversation that arrived by phone, or start one by email or WhatsApp. */
export function NewTicket() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [v, setV] = useState({ channel: "phone", subject: "", body: "", email: "", phone: "", name: "", orderNumber: "", priority: 3 });
  const { busy, msg, run } = useRunner();
  const f = (k: "subject" | "body" | "email" | "phone" | "name" | "orderNumber") => ({ value: v[k], onChange: (e: { target: { value: string } }) => setV({ ...v, [k]: e.target.value }), className: inputCls });
  if (!open) return <Button size="sm" variant="outline" onClick={() => setOpen(true)} data-testid="ticket-new-toggle">Log a conversation</Button>;
  return (
    <Panel title="Log a conversation" className="w-full" actions={<button type="button" className="link-hair text-[13px]" onClick={() => setOpen(false)}>Close</button>}>
      <form className="grid gap-4 md:grid-cols-3" onSubmit={async (e) => {
        e.preventDefault();
        const r = await run(() => adminFetch<{ id: string }>("/api/v1/admin/tickets", "POST", { ...v, name: v.name || null }));
        if (r.ok) router.push(`/admin/tickets/${r.data!.id}`);
      }}>
        <label><span className={labelCls}>Channel</span><select className={inputCls} value={v.channel} onChange={(e) => setV({ ...v, channel: e.target.value })}><option value="phone">Phone call</option><option value="email">Email</option><option value="whatsapp">WhatsApp</option></select></label>
        <label><span className={labelCls}>Priority</span><select className={inputCls} value={v.priority} onChange={(e) => setV({ ...v, priority: Number(e.target.value) })}>{[[1, "Urgent"], [2, "High"], [3, "Normal"], [4, "Low"]].map(([n, l]) => <option key={n} value={n}>{l}</option>)}</select></label>
        <label><span className={labelCls}>Order (optional)</span><input {...f("orderNumber")} placeholder="LE-…" /></label>
        <label><span className={labelCls}>Client name</span><input {...f("name")} /></label>
        <label><span className={labelCls}>Email</span><input type="email" {...f("email")} /></label>
        <label><span className={labelCls}>Phone (+33…)</span><input {...f("phone")} /></label>
        <label className="md:col-span-3"><span className={labelCls}>Subject</span><input {...f("subject")} /></label>
        <label className="md:col-span-3"><span className={labelCls}>What the client said</span><textarea rows={4} {...f("body")} className={`${inputCls} h-auto py-2`} /></label>
        <div className="flex items-center gap-4 md:col-span-3"><Button size="sm" disabled={busy}>Create ticket</Button><Notice msg={msg} /></div>
      </form>
    </Panel>
  );
}
