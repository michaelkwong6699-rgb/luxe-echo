"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Panel, inputCls, labelCls } from "@/components/admin/ui";
import { adminFetch } from "@/components/admin/fetch";

export interface VariantRow {
  id?: string; sku: string; size: string; color: string; colorHex: string; price: string; compareAtPrice: string; cost: string;
  stock: string; lowStockThreshold: string; weightGrams: string; barcode: string; measurements: string; orders: number;
}

const cell = "h-9 w-full min-w-0 border border-line bg-paper px-2 text-[13px] outline-none focus:border-ink";
const COLS: [keyof VariantRow, string, string][] = [
  ["sku", "SKU", "w-44"], ["color", "Colour", "w-28"], ["colorHex", "Hex", "w-24"], ["size", "Size", "w-20"], ["price", "Price USD", "w-24"],
  ["compareAtPrice", "Compare at", "w-24"], ["cost", "Cost", "w-24"], ["stock", "Stock", "w-20"], ["lowStockThreshold", "Low at", "w-16"],
  ["weightGrams", "Grams", "w-20"], ["barcode", "Barcode", "w-32"], ["measurements", "Measurements (JSON)", "w-56"],
];

/** The variant table plus a size × colour generator. Stock edits go to the inventory ledger. */
export function VariantsEditor({ productId, initial }: { productId: string; initial: VariantRow[] }) {
  const router = useRouter();
  const [rows, setRows] = useState(initial);
  const [msg, setMsg] = useState<{ tone: "ok" | "err"; text: string; fields?: Record<string, string[]> } | null>(null);
  const [busy, setBusy] = useState(false);
  const [matrix, setMatrix] = useState({ sizes: "", colors: "", price: "", stock: "0" });

  const update = (i: number, k: keyof VariantRow, val: string) => setRows((r) => r.map((row, j) => (j === i ? { ...row, [k]: val } : row)));

  async function save() {
    let payload;
    try {
      payload = rows.map(({ orders: _o, measurements, ...r }) => ({ ...r, measurements: measurements.trim() ? JSON.parse(measurements) : {} }));
    } catch {
      return setMsg({ tone: "err", text: "Measurements must be JSON, for example {\"unit\":\"mm\",\"width\":300}." });
    }
    setBusy(true);
    const res = await adminFetch(`/api/v1/admin/products/${productId}/variants`, "PUT", { variants: payload });
    setBusy(false);
    if (!res.ok) return setMsg({ tone: "err", text: res.error?.message === "Invalid input" ? "Some cells need attention." : (res.error?.message ?? "Save failed."), fields: res.error?.fields });
    setMsg({ tone: "ok", text: "Variants saved." });
    router.refresh();
  }

  async function generate() {
    const colors = matrix.colors.split("\n").map((l) => l.trim()).filter(Boolean).map((l) => {
      const hex = l.match(/#[0-9a-fA-F]{6}$/)?.[0];
      return { name: hex ? l.slice(0, -7).trim() : l, hex: hex ?? null };
    });
    const sizes = matrix.sizes.split(",").map((s) => s.trim()).filter(Boolean);
    setBusy(true);
    const res = await adminFetch<{ created: number }>(`/api/v1/admin/products/${productId}/variants/matrix`, "POST", { sizes, colors, price: matrix.price, stock: matrix.stock });
    setBusy(false);
    if (!res.ok) return setMsg({ tone: "err", text: res.error?.message === "Invalid input" ? "Enter a price and at least one size or colour." : (res.error?.message ?? "Failed.") });
    setMsg({ tone: "ok", text: `${res.data!.created} variants added.` });
    window.location.reload();
  }

  const fieldErr = (i: number, k: string) => msg?.fields?.[`variants.${i}.${k}`]?.[0];

  return (
    <Panel title={`Variants · ${rows.length}`}>
      <div className="overflow-x-auto">
        <table className="text-left text-[12px]" data-testid="variants-table">
          <thead>
            <tr>{COLS.map(([k, label]) => <th key={k} className="px-1 pb-2 font-medium uppercase tracking-[0.06em] text-ink-60">{label}</th>)}<th /></tr>
          </thead>
          <tbody>
            {rows.map((row, i) => (
              <tr key={row.id ?? `new-${i}`}>
                {COLS.map(([k, label, w]) => (
                  <td key={k} className={`px-1 py-1 align-top ${w}`}>
                    <input aria-label={`${label}, row ${i + 1}`} value={row[k] as string} onChange={(e) => update(i, k, e.target.value)} className={`${cell} ${fieldErr(i, k) ? "border-danger" : ""}`} title={fieldErr(i, k)} />
                  </td>
                ))}
                <td className="px-1 py-1 align-top">
                  <Button type="button" variant="ghost" size="bare" className="h-9 text-[11px]" disabled={row.orders > 0} title={row.orders ? "This variant has orders. Set its stock to 0 instead." : undefined} onClick={() => setRows((r) => r.filter((_, j) => j !== i))} aria-label={`Remove row ${i + 1}`}>Remove</Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-4">
        <Button type="button" variant="link" size="bare" className="text-[11px]" onClick={() => setRows((r) => [...r, { sku: "", size: "", color: "", colorHex: "", price: r.at(-1)?.price ?? "", compareAtPrice: "", cost: "", stock: "0", lowStockThreshold: "2", weightGrams: "", barcode: "", measurements: "{}", orders: 0 }])}>Add row</Button>
        <Button type="button" size="sm" disabled={busy} onClick={save} data-testid="variants-save">Save variants</Button>
        {msg && <p role="status" className={msg.tone === "ok" ? "text-[13px] text-success" : "text-[13px] text-danger"} data-testid="variants-message">{msg.text}</p>}
      </div>

      <details className="mt-8 border-t border-line pt-6">
        <summary className="label-caps cursor-pointer">Generate size × colour matrix</summary>
        <div className="mt-5 grid gap-5 md:grid-cols-4">
          <label className="md:col-span-1"><span className={labelCls}>Sizes, comma separated</span><input className={inputCls} value={matrix.sizes} onChange={(e) => setMatrix({ ...matrix, sizes: e.target.value })} placeholder="36, 37, 38" data-testid="matrix-sizes" /></label>
          <label className="md:col-span-1"><span className={labelCls}>Colours, one per line (optional #hex)</span><textarea className={`${inputCls} h-auto py-2`} rows={3} value={matrix.colors} onChange={(e) => setMatrix({ ...matrix, colors: e.target.value })} placeholder={"Noir #111111\nCognac #8a4b2a"} data-testid="matrix-colors" /></label>
          <label><span className={labelCls}>Price USD</span><input className={inputCls} value={matrix.price} onChange={(e) => setMatrix({ ...matrix, price: e.target.value })} data-testid="matrix-price" /></label>
          <label><span className={labelCls}>Starting stock</span><input className={inputCls} value={matrix.stock} onChange={(e) => setMatrix({ ...matrix, stock: e.target.value })} /></label>
        </div>
        <p className="mt-3 text-[12px] text-ink-60">Existing combinations are kept as they are. Unsaved edits in the table above are lost.</p>
        <Button type="button" size="sm" variant="outline" className="mt-4" disabled={busy} onClick={generate} data-testid="matrix-generate">Generate</Button>
      </details>
    </Panel>
  );
}
