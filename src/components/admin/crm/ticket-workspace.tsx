"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Panel, inputCls, labelCls } from "@/components/admin/ui";
import { adminFetch } from "@/components/admin/fetch";
import { cn } from "@/lib/utils";
import { Notice, staffLabel, useRunner } from "./shared";

type Message = { id: string; authorType: string; author: string; body: string; delivery: string | null; at: string };
type Macro = { id: string; name: string; body: string; setStatus: string | null };
type Staff = { id: string; name: string | null; email: string };
interface Props {
  id: string; status: string; channel: string; canEmail: boolean; macros: Macro[]; messages: Message[]; staff: Staff[];
  context: { firstName: string | null; orderNumber: string | null; ref: string };
  initial: { status: string; priority: number; assigneeId: string; orderNumber: string; tags: string[] };
}

const fill = (body: string, c: Props["context"]) =>
  body.replace(/\{\{\s*(first_name|order_number|ticket)\s*(?:\|([^}]*))?\}\}/g, (_, k: string, fb?: string) => {
    const v = k === "first_name" ? c.firstName : k === "order_number" ? c.orderNumber : c.ref;
    return v || (fb ?? "").trim();
  }).replace(/[ \t]+([,.])/g, "$1");

const DELIVERY: Record<string, string> = { "sent:email": "emailed", "sent:whatsapp": "sent on WhatsApp", manual: "not sent automatically: contact the client yourself" };

export function TicketWorkspace({ id, status, channel, canEmail, macros, messages, staff, context, initial }: Props) {
  const router = useRouter();
  const [body, setBody] = useState("");
  const [internal, setInternal] = useState(false);
  const [after, setAfter] = useState<"pending" | "resolved" | "open">("pending");
  const [meta, setMeta] = useState(initial);
  const [tag, setTag] = useState("");
  const reply = useRunner();
  const upd = useRunner();
  const closed = status === "closed";

  async function patch(change: Partial<typeof meta>) {
    const next = { ...meta, ...change };
    setMeta(next);
    const payload: Record<string, unknown> = {};
    if (change.status !== undefined) payload.status = change.status;
    if (change.priority !== undefined) payload.priority = change.priority;
    if (change.assigneeId !== undefined) payload.assigneeId = change.assigneeId || null;
    if (change.orderNumber !== undefined) payload.orderNumber = change.orderNumber || null;
    if (change.tags !== undefined) payload.tags = change.tags;
    const r = await upd.run(() => adminFetch(`/api/v1/admin/tickets/${id}`, "PATCH", payload), "Updated.");
    if (r.ok) router.refresh(); else setMeta(meta);
  }

  return (
    <div className="space-y-8">
      <ol className="space-y-4" data-testid="ticket-thread">
        {messages.map((m) => (
          <li key={m.id} data-testid={`msg-${m.authorType}`} className={cn("border p-4 text-[14px]", m.authorType === "customer" && "border-line bg-paper", m.authorType === "staff" && "ml-8 border-ink/30", m.authorType === "note" && "ml-8 border-warn/40 bg-warn/[0.04]", m.authorType === "system" && "border-dashed border-line text-ink-60")}>
            <p className="mb-2 text-[12px] text-ink-60">
              <span className="text-ink">{m.author}</span>{m.authorType === "note" && " · internal note"}{m.authorType === "system" && " · system"} · {new Date(m.at).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })}
              {m.authorType === "staff" && m.delivery && <> · {DELIVERY[m.delivery] ?? m.delivery}</>}
            </p>
            <p className="whitespace-pre-line">{m.body}</p>
          </li>
        ))}
      </ol>
      <Panel title={internal ? "Internal note" : "Reply"}>
        {closed ? <p className="text-[14px] text-ink-60">This ticket is closed. Reopen it to reply.</p> : (
          <form className="space-y-4" onSubmit={async (e) => {
            e.preventDefault();
            const r = await reply.run(() => adminFetch<{ delivery: string }>(`/api/v1/admin/tickets/${id}/reply`, "POST", { body, internal, status: internal ? null : after }));
            if (r.ok) {
              reply.setMsg({ tone: "ok", text: internal ? "Note added." : r.data!.delivery === "manual" ? "Saved. This channel cannot be sent automatically; contact the client directly." : "Reply sent." });
              setBody("");
              router.refresh();
            }
          }}>
            <div className="flex flex-wrap items-center gap-4 text-[13px]">
              <div role="radiogroup" aria-label="Message type" className="flex">
                <button type="button" role="radio" aria-checked={!internal} onClick={() => setInternal(false)} className={cn("border px-3 py-1", !internal ? "border-ink" : "border-line text-ink-60")}>Reply to client</button>
                <button type="button" role="radio" aria-checked={internal} onClick={() => setInternal(true)} className={cn("border border-l-0 px-3 py-1", internal ? "border-ink" : "border-line text-ink-60")} data-testid="ticket-note-toggle">Internal note</button>
              </div>
              {!internal && macros.length > 0 && (
                <label className="flex items-center gap-2"><span className="text-ink-60">Saved reply</span>
                  <select className={`${inputCls} h-8 w-56`} value="" data-testid="ticket-macro" onChange={(e) => {
                    const m = macros.find((x) => x.id === e.target.value);
                    if (!m) return;
                    setBody((b) => (b.trim() ? `${b.trimEnd()}\n\n` : "") + fill(m.body, context));
                    if (m.setStatus === "resolved" || m.setStatus === "pending") setAfter(m.setStatus);
                  }}>
                    <option value="">Insert…</option>
                    {macros.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
                  </select>
                </label>
              )}
            </div>
            <textarea aria-label={internal ? "Note" : "Reply"} rows={7} className={`${inputCls} h-auto py-2`} value={body} onChange={(e) => setBody(e.target.value)} data-testid="ticket-reply-body" />
            {!internal && <p className="text-[12px] text-ink-60">{channel === "whatsapp" ? "Goes by WhatsApp (within 24 hours of the client's last message), otherwise by email." : canEmail ? "Goes to the client by email, with a link to the conversation." : "No email on file: log it here and contact the client yourself."}</p>}
            <div className="flex flex-wrap items-center gap-4">
              {!internal && (
                <label className="flex items-center gap-2 text-[13px]"><span className="text-ink-60">Then set to</span>
                  <select className={`${inputCls} h-8 w-44`} value={after} onChange={(e) => setAfter(e.target.value as typeof after)} data-testid="ticket-after">
                    <option value="pending">Waiting on client</option><option value="resolved">Resolved</option><option value="open">Still open</option>
                  </select>
                </label>
              )}
              <Button size="sm" disabled={reply.busy || !body.trim()} data-testid="ticket-reply-send">{internal ? "Add note" : "Send reply"}</Button>
              <Notice msg={reply.msg} testId="ticket-reply-msg" />
            </div>
          </form>
        )}
      </Panel>
      <Panel title="Ticket">
        <div className="grid gap-4 md:grid-cols-2">
          <label><span className={labelCls}>Status</span>
            <select className={inputCls} value={meta.status} onChange={(e) => patch({ status: e.target.value })} data-testid="ticket-status-select">
              {["open", "pending", "resolved", "closed"].map((s) => <option key={s} value={s}>{s === "pending" ? "waiting on client" : s}</option>)}
            </select>
          </label>
          <label><span className={labelCls}>Priority</span>
            <select className={inputCls} value={meta.priority} onChange={(e) => patch({ priority: Number(e.target.value) })} data-testid="ticket-priority">
              {[[1, "Urgent (1 h)"], [2, "High (4 h)"], [3, "Normal (24 h)"], [4, "Low (48 h)"]].map(([n, l]) => <option key={n} value={n}>{l}</option>)}
            </select>
          </label>
          <label><span className={labelCls}>Assignee</span>
            <select className={inputCls} value={meta.assigneeId} onChange={(e) => patch({ assigneeId: e.target.value })} data-testid="ticket-assignee">
              <option value="">Unassigned</option>
              {staff.map((s) => <option key={s.id} value={s.id}>{staffLabel(s)}</option>)}
            </select>
          </label>
          <form onSubmit={(e) => { e.preventDefault(); void patch({ orderNumber: meta.orderNumber.trim().toUpperCase() }); }}>
            <label><span className={labelCls}>Linked order</span>
              <span className="flex gap-2"><input className={inputCls} value={meta.orderNumber} onChange={(e) => setMeta({ ...meta, orderNumber: e.target.value })} placeholder="LE-…" data-testid="ticket-order" /><Button size="sm" variant="outline" type="submit">Link</Button></span>
            </label>
          </form>
        </div>
        <div className="mt-5"><span className={labelCls}>Tags</span>
          <div className="flex flex-wrap items-center gap-2">
            {meta.tags.map((t) => <button key={t} type="button" className="border border-line px-2 py-0.5 text-[12px] hover:border-ink" onClick={() => patch({ tags: meta.tags.filter((x) => x !== t) })} aria-label={`Remove tag ${t}`}>{t} ×</button>)}
            <input aria-label="Add a tag" className={`${inputCls} h-8 w-40`} value={tag} onChange={(e) => setTag(e.target.value)} placeholder="Add tag, Enter" onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); const t = tag.trim().toLowerCase(); if (t && !meta.tags.includes(t)) void patch({ tags: [...meta.tags, t] }); setTag(""); } }} />
          </div>
        </div>
        <div className="mt-4"><Notice msg={upd.msg} /></div>
      </Panel>
    </div>
  );
}
