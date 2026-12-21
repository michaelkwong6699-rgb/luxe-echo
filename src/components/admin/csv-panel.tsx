"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button, buttonVariants } from "@/components/ui/button";
import { Panel } from "@/components/admin/ui";
import { MAX_CSV_BYTES } from "@/lib/csv";

type Counts = { created: number; updated: number; unchanged: number };
type Report = { errors: { row: number; message: string }[] } & ({ products: Counts; variants: Counts } | Counts);

const counts = (label: string, c: Counts) => `${label} ${c.created} new, ${c.updated} changed, ${c.unchanged} unchanged`;
const summary = (r: Report) => ("products" in r ? `${counts("products", r.products)} · ${counts("variants", r.variants)}` : counts("clients", r));

const KINDS = {
  products: { base: "/api/v1/admin/products", text: "One row per variant. Import adds or updates products by slug and variants by SKU. It never deletes. Images and the QC checklist are edited here in the admin." },
  customers: { base: "/api/v1/admin/customers", text: "One row per client. Import adds or updates clients by email and never deletes. Marketing consent is exported for reference only and is never imported." },
};

/** Export, then import with a dry run first: the report shows what would change before anything is saved. */
export function CsvPanel({ kind }: { kind: keyof typeof KINDS }) {
  const { base, text } = KINDS[kind];
  const router = useRouter();
  const [file, setFile] = useState<File | null>(null);
  const [report, setReport] = useState<{ dryRun: boolean; r: Report } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function run(dryRun: boolean) {
    if (!file) return;
    if (file.size > MAX_CSV_BYTES) return setError("The file is larger than 4 MB. Split it into smaller files.");
    setBusy(true);
    setError(null);
    const fd = new FormData();
    fd.set("file", file);
    fd.set("dryRun", String(dryRun));
    const res = await fetch(`${base}/import`, { method: "POST", body: fd });
    const json = await res.json().catch(() => ({}));
    setBusy(false);
    if (res.status === 401) return window.location.assign("/admin/login?expired=1");
    if (json.data) {
      setReport({ dryRun, r: json.data });
      if (!dryRun && !json.data.errors.length) router.refresh();
    } else setError(json.error?.message ?? "Import failed.");
  }

  return (
    <Panel title="CSV import and export">
      <p className="max-w-2xl text-[14px] text-ink-60">{text}</p>
      <div className="mt-5 flex flex-wrap items-center gap-3">
        <a href={`${base}/export`} className={buttonVariants({ variant: "outline", size: "sm" })} data-testid={`${kind}-export`}>Export CSV</a>
        <label className="text-[13px]">
          <span className="sr-only">CSV file</span>
          <input type="file" accept=".csv,text/csv" data-testid={`${kind}-import-file`} onChange={(e) => { setFile(e.target.files?.[0] ?? null); setReport(null); }} />
        </label>
        <Button size="sm" variant="outline" disabled={!file || busy} onClick={() => run(true)} data-testid={`${kind}-import-check`}>Check file</Button>
        <Button size="sm" disabled={!file || busy || !report?.dryRun || report.r.errors.length > 0} onClick={() => run(false)} data-testid={`${kind}-import-run`}>Import</Button>
      </div>
      {error && <p role="alert" className="mt-4 text-[13px] text-danger">{error}</p>}
      {report && (
        <div className="mt-5 text-[14px]" data-testid={`${kind}-import-report`} role="status">
          <p>
            {report.dryRun ? "Check: " : "Imported: "}
            {summary(report.r)}.
          </p>
          {report.r.errors.length > 0 && (
            <ul className="mt-3 list-disc space-y-1 pl-5 text-danger">
              {report.r.errors.slice(0, 50).map((e, i) => <li key={i}>Row {e.row}: {e.message}</li>)}
            </ul>
          )}
        </div>
      )}
    </Panel>
  );
}
