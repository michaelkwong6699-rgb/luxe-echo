"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Panel, inputCls, labelCls } from "@/components/admin/ui";
import { adminFetch } from "@/components/admin/fetch";
import { Notice, errorText, useRunner } from "./shared";

type Block =
  | { type: "heading"; text: string }
  | { type: "text"; text: string }
  | { type: "image"; url: string; alt: string; href?: string | null }
  | { type: "product"; slug: string }
  | { type: "button"; label: string; url: string }
  | { type: "divider" };
type BlockType = Block["type"];

interface Values { name: string; subject: string; preheader: string; segmentId: string; blocks: Block[] }

const NEW_BLOCK: Record<BlockType, (products: { slug: string }[]) => Block> = {
  heading: () => ({ type: "heading", text: "Heading" }),
  text: () => ({ type: "text", text: "" }),
  image: () => ({ type: "image", url: "", alt: "" }),
  product: (p) => ({ type: "product", slug: p[0]?.slug ?? "" }),
  button: () => ({ type: "button", label: "Discover", url: "/en" }),
  divider: () => ({ type: "divider" }),
};
const LABEL: Record<BlockType, string> = { heading: "Heading", text: "Text", image: "Image", product: "Product card", button: "Button", divider: "Divider" };

/** datetime-local value (browser time) for an ISO instant. */
const localInput = (iso: string | null) => {
  if (!iso) return "";
  const d = new Date(iso);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
};

export function CampaignEditor({ id, status, initial, segments, products, scheduledAt = null }: {
  id?: string; status: string; initial: Values; scheduledAt?: string | null;
  segments: { id: string; name: string; memberCount: number }[]; products: { slug: string; title: string }[];
}) {
  const router = useRouter();
  const [v, setV] = useState(initial);
  const [html, setHtml] = useState<string>("");
  const [previewErr, setPreviewErr] = useState<string | null>(null);
  const [testTo, setTestTo] = useState("");
  const [when, setWhen] = useState(localInput(scheduledAt));
  const save = useRunner();
  const send = useRunner();
  const editable = status === "draft" || status === "scheduled";
  const seq = useRef(0);
  const dirty = JSON.stringify(v) !== JSON.stringify(initial);

  useEffect(() => {
    const n = ++seq.current;
    const t = setTimeout(async () => {
      const res = await adminFetch<{ html: string }>("/api/v1/admin/campaigns/preview", "POST", { subject: v.subject || "Subject", preheader: v.preheader || null, blocks: v.blocks });
      if (n !== seq.current) return;
      if (res.ok) { setHtml(res.data!.html); setPreviewErr(null); } else setPreviewErr(errorText(res, "Complete the blocks to see the preview."));
    }, 500);
    return () => clearTimeout(t);
  }, [v.subject, v.preheader, v.blocks]);

  const setBlock = (i: number, b: Block) => setV({ ...v, blocks: v.blocks.map((x, j) => (j === i ? b : x)) });
  const moveBlock = (i: number, d: -1 | 1) => {
    const j = i + d;
    if (j < 0 || j >= v.blocks.length) return;
    const blocks = [...v.blocks];
    [blocks[i], blocks[j]] = [blocks[j]!, blocks[i]!];
    setV({ ...v, blocks });
  };

  async function persist() {
    const body = { ...v, preheader: v.preheader || null, segmentId: v.segmentId || null };
    const res = await save.run(() => adminFetch<{ id: string }>(id ? `/api/v1/admin/campaigns/${id}` : "/api/v1/admin/campaigns", id ? "PUT" : "POST", body), "Saved.");
    if (res.ok) { if (!id) router.push(`/admin/crm/campaigns/${res.data!.id}`); else router.refresh(); }
    return res.ok;
  }

  return (
    <div className="grid gap-8 xl:grid-cols-[minmax(0,1fr)_640px]">
      <div className="space-y-8">
        <Panel title="Message">
          <fieldset disabled={!editable} className="grid gap-4 md:grid-cols-2">
            <label><span className={labelCls}>Internal name</span><input className={inputCls} value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} data-testid="campaign-name" /></label>
            <label><span className={labelCls}>Send to segment</span>
              <select className={inputCls} value={v.segmentId} onChange={(e) => setV({ ...v, segmentId: e.target.value })} data-testid="campaign-segment">
                <option value="">Choose later</option>
                {segments.map((s) => <option key={s.id} value={s.id}>{s.name} ({s.memberCount})</option>)}
              </select>
            </label>
            <label className="md:col-span-2"><span className={labelCls}>Subject line</span><input className={inputCls} value={v.subject} onChange={(e) => setV({ ...v, subject: e.target.value })} data-testid="campaign-subject" /></label>
            <label className="md:col-span-2"><span className={labelCls}>Preview text (shown after the subject in most inboxes)</span><input className={inputCls} value={v.preheader} onChange={(e) => setV({ ...v, preheader: e.target.value })} /></label>
          </fieldset>
        </Panel>
        <Panel title="Blocks">
          <p className="mb-4 text-[12px] text-ink-60">Write {"{{first_name|client}}"} to greet each client by name, with a fallback. In text, [label](https://…) makes a link.</p>
          <fieldset disabled={!editable}>
            <ol className="space-y-3" data-testid="campaign-blocks">
              {v.blocks.map((b, i) => (
                <li key={i} className="border border-line p-3" data-testid="campaign-block">
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <span className="label-caps text-ink-60">{LABEL[b.type]}</span>
                    <span className="flex gap-1 text-[13px]">
                      <button type="button" className="px-2 text-ink-60 hover:text-ink disabled:opacity-30" disabled={i === 0} onClick={() => moveBlock(i, -1)} aria-label="Move up">↑</button>
                      <button type="button" className="px-2 text-ink-60 hover:text-ink disabled:opacity-30" disabled={i === v.blocks.length - 1} onClick={() => moveBlock(i, 1)} aria-label="Move down">↓</button>
                      <button type="button" className="px-2 text-ink-60 hover:text-ink" onClick={() => setV({ ...v, blocks: v.blocks.filter((_, j) => j !== i) })} aria-label="Remove block">×</button>
                    </span>
                  </div>
                  <BlockFields b={b} set={(nb) => setBlock(i, nb)} products={products} />
                </li>
              ))}
            </ol>
            <div className="mt-4 flex flex-wrap gap-2">
              {(Object.keys(LABEL) as BlockType[]).map((t) => (
                <button key={t} type="button" className="border border-line px-3 py-1 text-[12px] hover:border-ink" onClick={() => setV({ ...v, blocks: [...v.blocks, NEW_BLOCK[t](products)] })} data-testid={`add-block-${t}`}>+ {LABEL[t]}</button>
              ))}
            </div>
          </fieldset>
          {editable && (
            <div className="mt-6 flex items-center gap-4">
              <Button size="sm" onClick={persist} disabled={save.busy || v.name.trim().length < 2 || v.subject.trim().length < 2} data-testid="campaign-save">{id ? "Save" : "Create campaign"}</Button>
              <Notice msg={save.msg} testId="campaign-save-msg" />
            </div>
          )}
        </Panel>
        {id && editable && (
          <Panel title="Test and send">
            <div className="space-y-6">
              <form className="flex flex-wrap items-end gap-3" onSubmit={async (e) => {
                e.preventDefault();
                if (dirty && !(await persist())) return;
                const emails = testTo.split(/[\s,;]+/).filter(Boolean);
                await send.run(() => adminFetch(`/api/v1/admin/campaigns/${id}/test`, "POST", { emails }), `Test sent to ${emails.length} ${emails.length === 1 ? "address" : "addresses"}.`);
              }}>
                <label className="min-w-64 flex-1"><span className={labelCls}>Send a test to (up to 5, comma separated)</span><input className={inputCls} value={testTo} onChange={(e) => setTestTo(e.target.value)} data-testid="campaign-test-to" /></label>
                <Button size="sm" variant="outline" disabled={send.busy || !testTo.trim()} data-testid="campaign-test-send">Send test</Button>
              </form>
              <div className="flex flex-wrap items-end gap-3">
                <label><span className={labelCls}>Send at (your local time; empty sends now)</span><input type="datetime-local" className={`${inputCls} w-56`} value={when} onChange={(e) => setWhen(e.target.value)} data-testid="campaign-when" /></label>
                <Button size="sm" disabled={send.busy || !v.segmentId} data-testid="campaign-schedule" onClick={async () => {
                  if (dirty && !(await persist())) return;
                  const seg = segments.find((s) => s.id === v.segmentId);
                  if (!confirm(`${when ? "Schedule" : "Send"} "${v.subject}" to ${seg?.name ?? "the segment"}${when ? ` at ${when.replace("T", " ")}` : " now"}? Only clients who accept marketing receive it.`)) return;
                  const r = await send.run(() => adminFetch(`/api/v1/admin/campaigns/${id}/schedule`, "POST", { at: when ? new Date(when).toISOString() : null }), when ? "Scheduled." : "Sending within a minute.");
                  if (r.ok) router.refresh();
                }}>{when ? "Schedule" : "Send now"}</Button>
                {status === "scheduled" && <Button size="sm" variant="ghost" disabled={send.busy} onClick={async () => { const r = await send.run(() => adminFetch(`/api/v1/admin/campaigns/${id}/schedule`, "DELETE"), "Back to draft."); if (r.ok) router.refresh(); }}>Unschedule</Button>}
              </div>
              {!v.segmentId && <p className="text-[12px] text-ink-60">Choose a segment and save to schedule.</p>}
              <Notice msg={send.msg} testId="campaign-send-msg" />
            </div>
          </Panel>
        )}
      </div>
      <Panel title="Preview" className="xl:sticky xl:top-6 xl:self-start">
        {previewErr && <p className="mb-3 text-[13px] text-ink-60">{previewErr}</p>}
        <iframe title="Email preview" sandbox="" srcDoc={html} className="h-[720px] w-full border border-line bg-white" data-testid="campaign-preview" />
      </Panel>
    </div>
  );
}

function BlockFields({ b, set, products }: { b: Block; set: (b: Block) => void; products: { slug: string; title: string }[] }) {
  switch (b.type) {
    case "heading":
      return <input aria-label="Heading" className={inputCls} value={b.text} onChange={(e) => set({ ...b, text: e.target.value })} />;
    case "text":
      return <textarea aria-label="Text" rows={5} className={`${inputCls} h-auto py-2`} value={b.text} onChange={(e) => set({ ...b, text: e.target.value })} data-testid="block-text" />;
    case "image":
      return (
        <div className="grid gap-2 md:grid-cols-3">
          <input aria-label="Image URL" placeholder="https://… or /media/…" className={inputCls} value={b.url} onChange={(e) => set({ ...b, url: e.target.value })} />
          <input aria-label="Alt text" placeholder="Describe the image" className={inputCls} value={b.alt} onChange={(e) => set({ ...b, alt: e.target.value })} />
          <input aria-label="Link" placeholder="Link (optional)" className={inputCls} value={b.href ?? ""} onChange={(e) => set({ ...b, href: e.target.value || null })} />
        </div>
      );
    case "product":
      return (
        <select aria-label="Product" className={inputCls} value={b.slug} onChange={(e) => set({ ...b, slug: e.target.value })} data-testid="block-product">
          {!products.some((p) => p.slug === b.slug) && <option value={b.slug}>{b.slug || "Choose a product"}</option>}
          {products.map((p) => <option key={p.slug} value={p.slug}>{p.title}</option>)}
        </select>
      );
    case "button":
      return (
        <div className="grid gap-2 md:grid-cols-2">
          <input aria-label="Button label" className={inputCls} value={b.label} onChange={(e) => set({ ...b, label: e.target.value })} />
          <input aria-label="Button link" className={inputCls} value={b.url} onChange={(e) => set({ ...b, url: e.target.value })} />
        </div>
      );
    case "divider":
      return <hr className="border-line" />;
  }
}
