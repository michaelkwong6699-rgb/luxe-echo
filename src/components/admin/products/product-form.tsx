"use client";

import { useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Panel, inputCls, labelCls } from "@/components/admin/ui";
import { adminFetch } from "@/components/admin/fetch";

export interface ProductFormValues {
  title: string; slug: string; subtitle: string; description: string; status: "draft" | "active" | "archived"; categoryId: string;
  collectionLine: string; material: string; origin: string; atelier: string; craftHours: string; editionSize: string; careInstructions: string;
  seoTitle: string; seoDescription: string; qcChecklist: { id: number; label: string }[]; collectionIds: string[];
}

interface Props {
  productId?: string;
  initial: ProductFormValues;
  categories: { id: string; name: string }[];
  collections: { id: string; title: string }[];
  qcTemplates: Record<string, { id: number; label: string }[]>;
}

const slugify = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 80);

function Field({ label, name, errors, children, hint }: { label: string; name: string; errors: Record<string, string[]>; children: ReactNode; hint?: string }) {
  const err = errors[name]?.[0];
  return (
    <label className="block">
      <span className={labelCls}>{label}</span>
      {children}
      {hint && !err && <span className="mt-1 block text-[12px] text-ink-60">{hint}</span>}
      {err && <span className="mt-1 block text-[12px] text-danger" role="alert">{err}</span>}
    </label>
  );
}

/** Core details, provenance, SEO, collections and the QC checklist. Saves as one audited update. */
export function ProductForm({ productId, initial, categories, collections, qcTemplates }: Props) {
  const router = useRouter();
  const [v, setV] = useState(initial);
  const [slugTouched, setSlugTouched] = useState(Boolean(productId));
  const [errors, setErrors] = useState<Record<string, string[]>>({});
  const [message, setMessage] = useState<{ tone: "ok" | "err"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof ProductFormValues>(k: K, val: ProductFormValues[K]) => setV((s) => ({ ...s, [k]: val }));
  const text = (k: keyof ProductFormValues) => ({ value: v[k] as string, onChange: (e: { target: { value: string } }) => set(k, e.target.value as never), className: inputCls, name: k });

  async function save() {
    setBusy(true);
    setMessage(null);
    const res = await adminFetch<{ id: string }>(productId ? `/api/v1/admin/products/${productId}` : "/api/v1/admin/products", productId ? "PATCH" : "POST", v);
    setBusy(false);
    if (!res.ok) {
      setErrors(res.error?.fields ?? {});
      setMessage({ tone: "err", text: res.error?.message === "Invalid input" ? "Some fields need attention." : (res.error?.message ?? "Save failed.") });
      return;
    }
    setErrors({});
    if (!productId) return router.push(`/admin/products/${res.data!.id}`);
    setMessage({ tone: "ok", text: "Saved." });
    router.refresh();
  }

  const qc = v.qcChecklist;
  const setQc = (items: { label: string }[]) => set("qcChecklist", items.map((x, i) => ({ id: i + 1, label: x.label })));

  return (
    <form onSubmit={(e) => { e.preventDefault(); void save(); }} className="space-y-6" data-testid="product-form" noValidate>
      <Panel title="Details">
        <div className="grid gap-5 md:grid-cols-2">
          <Field label="Title" name="title" errors={errors}>
            <input {...text("title")} onChange={(e) => { set("title", e.target.value); if (!slugTouched) set("slug", slugify(e.target.value)); }} required />
          </Field>
          <Field label="URL slug" name="slug" errors={errors} hint="Changing it changes the product's address.">
            <input {...text("slug")} onChange={(e) => { setSlugTouched(true); set("slug", e.target.value); }} required />
          </Field>
          <Field label="Subtitle" name="subtitle" errors={errors}><input {...text("subtitle")} /></Field>
          <Field label="Category" name="categoryId" errors={errors}>
            <select {...text("categoryId")} onChange={(e) => set("categoryId", e.target.value)}>
              {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </Field>
          <Field label="Status" name="status" errors={errors} hint={productId ? "Active needs at least one variant and one image." : "New products start as drafts."}>
            <select {...text("status")} onChange={(e) => set("status", e.target.value as ProductFormValues["status"])} disabled={!productId}>
              <option value="draft">Draft</option>
              <option value="active">Active</option>
              <option value="archived">Archived</option>
            </select>
          </Field>
          <Field label="Collection line" name="collectionLine" errors={errors}><input {...text("collectionLine")} /></Field>
          <div className="md:col-span-2">
            <Field label="Description" name="description" errors={errors}><textarea {...text("description")} rows={5} className={`${inputCls} h-auto py-2`} /></Field>
          </div>
        </div>
      </Panel>

      <Panel title="Provenance">
        <p className="mb-5 text-[13px] text-ink-60">Leave origin and atelier empty until supplier documents confirm them.</p>
        <div className="grid gap-5 md:grid-cols-2">
          <Field label="Material" name="material" errors={errors}><input {...text("material")} /></Field>
          <Field label="Origin" name="origin" errors={errors}><input {...text("origin")} /></Field>
          <Field label="Atelier" name="atelier" errors={errors}><input {...text("atelier")} /></Field>
          <Field label="Craft hours" name="craftHours" errors={errors}><input {...text("craftHours")} inputMode="numeric" /></Field>
          <Field label="Edition size" name="editionSize" errors={errors}><input {...text("editionSize")} inputMode="numeric" /></Field>
          <div className="md:col-span-2">
            <Field label="Care instructions" name="careInstructions" errors={errors}><textarea {...text("careInstructions")} rows={3} className={`${inputCls} h-auto py-2`} /></Field>
          </div>
        </div>
      </Panel>

      <Panel title="Collections">
        <fieldset className="flex flex-wrap gap-x-6 gap-y-2 text-[14px]">
          <legend className="sr-only">Collections</legend>
          {collections.map((c) => (
            <label key={c.id} className="flex items-center gap-2">
              <input type="checkbox" checked={v.collectionIds.includes(c.id)} onChange={(e) => set("collectionIds", e.target.checked ? [...v.collectionIds, c.id] : v.collectionIds.filter((x) => x !== c.id))} />
              {c.title}
            </label>
          ))}
        </fieldset>
      </Panel>

      <Panel title="Search">
        <div className="grid gap-5 md:grid-cols-2">
          <Field label="SEO title" name="seoTitle" errors={errors} hint={`${v.seoTitle.length}/70`}><input {...text("seoTitle")} maxLength={70} /></Field>
          <Field label="SEO description" name="seoDescription" errors={errors} hint={`${v.seoDescription.length}/160`}><input {...text("seoDescription")} maxLength={160} /></Field>
        </div>
      </Panel>

      <Panel
        title={`QC checklist · ${qc.length} points`}
        actions={<Button type="button" variant="link" size="bare" className="text-[11px]" onClick={() => qcTemplates[v.categoryId] && set("qcChecklist", qcTemplates[v.categoryId]!)} data-testid="qc-reset">Reset to category template</Button>}
      >
        <ol className="space-y-2" data-testid="qc-list">
          {qc.map((item, i) => (
            <li key={i} className="flex items-center gap-3">
              <span className="w-6 text-right text-[12px] tabular-nums text-ink-60">{i + 1}</span>
              <input aria-label={`QC point ${i + 1}`} value={item.label} className={inputCls} onChange={(e) => setQc(qc.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))} />
              <Button type="button" variant="ghost" size="bare" className="text-[11px]" aria-label={`Remove QC point ${i + 1}`} onClick={() => setQc(qc.filter((_, j) => j !== i))}>Remove</Button>
            </li>
          ))}
        </ol>
        {errors.qcChecklist && <p className="mt-2 text-[12px] text-danger">{errors.qcChecklist[0]}</p>}
        <Button type="button" variant="link" size="bare" className="mt-4 text-[11px]" onClick={() => setQc([...qc, { label: "" }])}>Add point</Button>
      </Panel>

      <div className="sticky bottom-0 flex items-center gap-4 border-t border-line bg-paper/95 py-4 backdrop-blur">
        <Button type="submit" size="sm" disabled={busy} data-testid="product-save">{productId ? "Save changes" : "Create draft"}</Button>
        {message && <p role="status" className={message.tone === "ok" ? "text-[13px] text-success" : "text-[13px] text-danger"} data-testid="product-message">{message.text}</p>}
      </div>
    </form>
  );
}
