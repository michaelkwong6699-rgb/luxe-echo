"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { useRouter, usePathname } from "@/lib/i18n/navigation";
import { Button } from "@/components/ui/button";
import type { Facets, ListingQuery } from "@/modules/catalog/listing";
import { toSearchParams } from "@/modules/catalog/listing";

type Multi = "category" | "size" | "color" | "price";

export function FilterPanel({ facets, query, total, showCategory }: { facets: Facets; query: ListingQuery; total: number; showCategory: boolean }) {
  const t = useTranslations("listing");
  const router = useRouter();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<ListingQuery>(query);
  const panel = useRef<HTMLDivElement>(null);
  const opener = useRef<HTMLButtonElement>(null);

  useEffect(() => setDraft(query), [query]);
  useEffect(() => {
    if (!open) return;
    panel.current?.querySelector<HTMLElement>("[data-autofocus]")?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    const o = opener.current;
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
      o?.focus();
    };
  }, [open]);

  const toggle = (key: Multi, value: string) =>
    setDraft((d) => {
      const list = d[key] as string[];
      return { ...d, [key]: list.includes(value) ? list.filter((v) => v !== value) : [...list, value], page: 1 } as ListingQuery;
    });

  const apply = () => {
    const sp = toSearchParams({ ...draft, page: 1 });
    router.push(`${pathname}${sp.size ? `?${sp}` : ""}`, { scroll: false });
    setOpen(false);
  };
  const activeCount = query.size.length + query.color.length + query.price.length + query.category.length + (query.inStock ? 1 : 0);

  const group = (key: Multi, title: string, values: Facets[Multi], label: (v: string) => string) =>
    values.length > 0 && (
      <fieldset className="border-t border-line py-6">
        <legend className="label-caps float-left mb-5 w-full text-ink-60">{title}</legend>
        <div className={key === "size" ? "clear-both flex flex-wrap gap-2" : "clear-both space-y-3"}>
          {values.map((f) => {
            const checked = (draft[key] as string[]).includes(f.value);
            return key === "size" ? (
              <label key={f.value} className={`cursor-pointer border px-3 py-2 text-[13px] ${checked ? "border-ink bg-ink text-paper" : "border-line"}`}>
                <input type="checkbox" className="sr-only" checked={checked} onChange={() => toggle(key, f.value)} />
                {f.value} <span className="text-[11px] opacity-60">({f.count})</span>
              </label>
            ) : (
              <label key={f.value} className="flex cursor-pointer items-center gap-3 text-[14px]">
                <input type="checkbox" className="size-4 accent-[var(--ink)]" checked={checked} onChange={() => toggle(key, f.value)} />
                {"hex" in f && f.hex && <span className="size-3 rounded-full ring-1 ring-ink/20" style={{ backgroundColor: f.hex }} />}
                <span>{label(f.value)}</span>
                <span className="ml-auto text-[12px] text-ink-30">{f.count}</span>
              </label>
            );
          })}
        </div>
      </fieldset>
    );

  return (
    <>
      <button ref={opener} type="button" className="label-caps link-hair" onClick={() => setOpen(true)} aria-haspopup="dialog" data-testid="filter-button">
        {t("filter")}{activeCount > 0 && ` (${activeCount})`}
      </button>
      {open && (
        <div className="fixed inset-0 z-50">
          <div className="absolute inset-0 bg-night/40" onClick={() => setOpen(false)} aria-hidden />
          <div ref={panel} role="dialog" aria-modal="true" aria-labelledby="filter-title" className="rise absolute inset-y-0 left-0 flex w-full max-w-[420px] flex-col bg-paper">
            <div className="flex h-[72px] items-center justify-between border-b border-line px-8 md:h-[88px]">
              <h2 id="filter-title" className="label-caps">{t("filter")}</h2>
              <button type="button" className="label-caps" onClick={() => setOpen(false)} data-autofocus>{t("close")}</button>
            </div>
            <div className="flex-1 overflow-y-auto px-8">
              {showCategory && group("category", t("category"), facets.category, (v) => t(`categories.${v}` as never))}
              {group("size", t("size"), facets.size, (v) => v)}
              {group("color", t("colour"), facets.color, (v) => v)}
              {group("price", t("price"), facets.price, (v) => t(`priceBands.${v}` as never))}
              <div className="border-t border-line py-6">
                <label className="flex cursor-pointer items-center gap-3 text-[14px]">
                  <input type="checkbox" className="size-4 accent-[var(--ink)]" checked={draft.inStock} onChange={(e) => setDraft((d) => ({ ...d, inStock: e.target.checked, page: 1 }))} />
                  {t("inStock")}
                  <span className="ml-auto text-[12px] text-ink-30">{facets.inStock}</span>
                </label>
              </div>
            </div>
            <div className="flex gap-4 border-t border-line p-8">
              <Button variant="outline" className="flex-1" onClick={() => setDraft({ ...query, category: [], size: [], color: [], price: [], inStock: false, page: 1 })}>
                {t("clear")}
              </Button>
              <Button className="flex-1" onClick={apply} data-testid="filter-apply">{t("apply")}</Button>
            </div>
            <p className="sr-only" aria-live="polite">{t("resultCount", { count: total })}</p>
          </div>
        </div>
      )}
    </>
  );
}
