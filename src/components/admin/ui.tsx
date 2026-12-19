import type { ReactNode } from "react";
import Link from "next/link";
import { cn } from "@/lib/utils";

export function PageHeader({ title, eyebrow, actions, children }: { title: string; eyebrow?: string; actions?: ReactNode; children?: ReactNode }) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-6 border-b border-line pb-8">
      <div>
        {eyebrow && <p className="label-caps text-ink-60">{eyebrow}</p>}
        <h1 className="display mt-2 text-[40px] leading-none">{title}</h1>
        {children && <div className="mt-3 text-[14px] text-ink-60">{children}</div>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-3">{actions}</div>}
    </header>
  );
}

export function Panel({ title, children, className, actions }: { title?: string; children: ReactNode; className?: string; actions?: ReactNode }) {
  return (
    <section className={cn("border border-line bg-paper p-6", className)}>
      {(title || actions) && (
        <div className="mb-5 flex items-center justify-between gap-4">
          {title && <h2 className="label-caps">{title}</h2>}
          {actions}
        </div>
      )}
      {children}
    </section>
  );
}

const TONES: Record<string, string> = {
  neutral: "border-line text-ink-60",
  info: "border-ink/30 text-ink",
  success: "border-success/40 text-success",
  warn: "border-warn/40 text-warn",
  danger: "border-danger/40 text-danger",
};

export function Pill({ children, tone = "neutral", testId }: { children: ReactNode; tone?: keyof typeof TONES; testId?: string }) {
  return <span data-testid={testId} className={cn("inline-flex items-center border px-2 py-0.5 text-[11px] uppercase tracking-[0.08em]", TONES[tone])}>{children}</span>;
}

const STATUS_TONE: Record<string, keyof typeof TONES> = {
  awaiting_payment: "neutral", pending: "neutral", paid: "info", qc_pending: "warn", qc_sent: "info", packed: "info",
  shipped: "success", delivered: "success", cancelled: "neutral", refunded: "danger",
  active: "success", draft: "neutral", archived: "neutral",
};

export function StatusPill({ status }: { status: string }) {
  return <Pill tone={STATUS_TONE[status] ?? "neutral"} testId="status-pill">{status.replace(/_/g, " ")}</Pill>;
}

export function Table({ children }: { children: ReactNode }) {
  return (
    <div className="overflow-x-auto border border-line">
      <table className="w-full border-collapse text-left text-[14px] [&_td]:border-t [&_td]:border-line [&_td]:px-4 [&_td]:py-3 [&_th]:px-4 [&_th]:py-3 [&_th]:text-[11px] [&_th]:font-medium [&_th]:uppercase [&_th]:tracking-[0.08em] [&_th]:text-ink-60">
        {children}
      </table>
    </div>
  );
}

export function Pagination({ page, pages, href }: { page: number; pages: number; href: (p: number) => string }) {
  if (pages <= 1) return null;
  return (
    <nav className="mt-6 flex items-center gap-4 text-[13px]" aria-label="Pagination">
      {page > 1 ? <Link className="link-hair" href={href(page - 1)}>Previous</Link> : <span className="text-ink-30">Previous</span>}
      <span className="text-ink-60">Page {page} of {pages}</span>
      {page < pages ? <Link className="link-hair" href={href(page + 1)}>Next</Link> : <span className="text-ink-30">Next</span>}
    </nav>
  );
}

export function Dl({ rows }: { rows: [string, ReactNode][] }) {
  return (
    <dl className="grid grid-cols-[minmax(120px,auto)_1fr] gap-x-6 gap-y-2 text-[14px]">
      {rows.map(([k, v]) => (
        <div key={k} className="contents">
          <dt className="text-ink-60">{k}</dt>
          <dd>{v ?? "—"}</dd>
        </div>
      ))}
    </dl>
  );
}

export const inputCls = "h-10 w-full border border-line bg-paper px-3 text-[14px] outline-none focus:border-ink";
export const labelCls = "mb-1.5 block text-[12px] text-ink-60";

/** A file download from an admin API route (a plain link: the browser saves the response). */
export function DownloadLink({ href, children, className, testId }: { href: string; children: ReactNode; className?: string; testId?: string }) {
  return <a href={href} download className={className} data-testid={testId}>{children}</a>;
}
