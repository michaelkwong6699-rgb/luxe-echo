"use client";

import { useRef, useState } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Panel, inputCls } from "@/components/admin/ui";
import { adminFetch } from "@/components/admin/fetch";

export interface MediaItem { id: string; url: string; alt: string; role: string; color: string }

const ROLES = ["primary", "secondary", "colour", "detail", "gallery"] as const;

/** Upload, reorder (drag, or the arrow buttons from the keyboard), alt text, role and colour per image. */
export function MediaManager({ productId, initial }: { productId: string; initial: MediaItem[] }) {
  const router = useRouter();
  const [items, setItems] = useState(initial);
  const [dirty, setDirty] = useState(false);
  const [msg, setMsg] = useState<{ tone: "ok" | "err"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const dragFrom = useRef<number | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const move = (from: number, to: number) => {
    if (to < 0 || to >= items.length || from === to) return;
    setItems((list) => { const next = [...list]; const [x] = next.splice(from, 1); next.splice(to, 0, x!); return next; });
    setDirty(true);
  };
  const edit = (i: number, patch: Partial<MediaItem>) => { setItems((l) => l.map((x, j) => (j === i ? { ...x, ...patch } : x))); setDirty(true); };

  async function upload(files: FileList | null) {
    if (!files?.length) return;
    const fd = new FormData();
    for (const f of Array.from(files)) fd.append("files", f);
    setBusy(true);
    const res = await adminFetch<{ added: number }>(`/api/v1/admin/products/${productId}/media`, "POST", fd);
    setBusy(false);
    if (fileRef.current) fileRef.current.value = "";
    if (!res.ok) return setMsg({ tone: "err", text: res.error?.message ?? "Upload failed." });
    window.location.reload();
  }

  async function save() {
    setBusy(true);
    const res = await adminFetch(`/api/v1/admin/products/${productId}/media`, "PATCH", { order: items.map((x) => x.id), items: items.map((x) => ({ id: x.id, alt: x.alt, role: x.role, color: x.color || null })) });
    setBusy(false);
    if (!res.ok) return setMsg({ tone: "err", text: res.error?.message === "Invalid input" ? "Every image needs alt text." : (res.error?.message ?? "Save failed.") });
    setDirty(false);
    setMsg({ tone: "ok", text: "Images saved." });
    router.refresh();
  }

  async function remove(id: string) {
    if (!window.confirm("Remove this image from the product?")) return;
    setBusy(true);
    const res = await adminFetch(`/api/v1/admin/products/${productId}/media/${id}`, "DELETE");
    setBusy(false);
    if (!res.ok) return setMsg({ tone: "err", text: res.error?.message ?? "Remove failed." });
    setItems((l) => l.filter((x) => x.id !== id));
    router.refresh();
  }

  return (
    <Panel title={`Images · ${items.length}`}>
      <ol className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4" data-testid="media-list">
        {items.map((m, i) => (
          <li
            key={m.id}
            draggable
            onDragStart={() => { dragFrom.current = i; }}
            onDragOver={(e) => e.preventDefault()}
            onDrop={() => { if (dragFrom.current !== null) move(dragFrom.current, i); dragFrom.current = null; }}
            className="border border-line p-3"
            data-testid="media-item"
          >
            <div className="relative aspect-[4/5] cursor-grab bg-ivory">
              {m.url.endsWith(".mp4") ? <video src={m.url} muted playsInline preload="metadata" aria-label={m.alt} className="absolute inset-0 h-full w-full object-cover" /> : <Image src={m.url} alt={m.alt} fill sizes="240px" className="object-cover" />}
              <span className="absolute left-2 top-2 bg-paper px-1.5 text-[11px] tabular-nums">{i + 1}</span>
            </div>
            <input aria-label={`Alt text, image ${i + 1}`} className={`${inputCls} mt-3 h-9 text-[13px]`} value={m.alt} onChange={(e) => edit(i, { alt: e.target.value })} placeholder="Alt text" />
            <div className="mt-2 flex gap-2">
              <select aria-label={`Role, image ${i + 1}`} className={`${inputCls} h-9 text-[13px]`} value={i === 0 ? "primary" : m.role} disabled={i === 0} onChange={(e) => edit(i, { role: e.target.value })}>
                {ROLES.map((r) => <option key={r} value={r} disabled={r === "primary"}>{r}</option>)}
              </select>
              <input aria-label={`Colour, image ${i + 1}`} className={`${inputCls} h-9 text-[13px]`} value={m.color} onChange={(e) => edit(i, { color: e.target.value })} placeholder="Colour" />
            </div>
            <div className="mt-2 flex items-center justify-between text-[11px]">
              <span className="flex gap-1">
                <Button type="button" variant="ghost" size="bare" className="px-1" aria-label={`Move image ${i + 1} earlier`} disabled={i === 0} onClick={() => move(i, i - 1)}>←</Button>
                <Button type="button" variant="ghost" size="bare" className="px-1" aria-label={`Move image ${i + 1} later`} disabled={i === items.length - 1} onClick={() => move(i, i + 1)} data-testid="media-later">→</Button>
              </span>
              <Button type="button" variant="ghost" size="bare" className="text-[11px]" onClick={() => remove(m.id)}>Remove</Button>
            </div>
          </li>
        ))}
      </ol>
      <div className="mt-5 flex flex-wrap items-center gap-4">
        <label className="text-[13px]">
          <span className="sr-only">Upload images</span>
          <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp,video/mp4" multiple onChange={(e) => upload(e.target.files)} disabled={busy} data-testid="media-upload" />
        </label>
        <Button type="button" size="sm" disabled={busy || !dirty} onClick={save} data-testid="media-save">Save order and details</Button>
        {msg && <p role="status" className={msg.tone === "ok" ? "text-[13px] text-success" : "text-[13px] text-danger"}>{msg.text}</p>}
      </div>
      <p className="mt-2 text-[12px] text-ink-60">JPEG, PNG or WebP up to 20 MB. The first image is the primary one.</p>
    </Panel>
  );
}
