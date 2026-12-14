"use client";

import { useEffect, useId, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Link } from "@/lib/i18n/navigation";
import { Price } from "../price";
import type { SearchHit } from "@/modules/search/service";

const RECENT_KEY = "le_recent_searches";
const DEBOUNCE_MS = 200;

function readRecent(): string[] {
  try {
    return JSON.parse(localStorage.getItem(RECENT_KEY) ?? "[]").slice(0, 5);
  } catch {
    return [];
  }
}

export function InstantSearch({ initialQuery }: { initialQuery: string }) {
  const t = useTranslations("search");
  const locale = useLocale();
  const id = useId();
  const [q, setQ] = useState(initialQuery);
  const [hits, setHits] = useState<SearchHit[]>([]);
  const [loading, setLoading] = useState(false);
  const [recent, setRecent] = useState<string[]>([]);
  const ctrl = useRef<AbortController | null>(null);

  useEffect(() => setRecent(readRecent()), []);

  useEffect(() => {
    const query = q.trim();
    const url = new URL(window.location.href);
    if (query) url.searchParams.set("q", query);
    else url.searchParams.delete("q");
    window.history.replaceState(null, "", url);
    if (!query) {
      setHits([]);
      return;
    }
    const timer = setTimeout(async () => {
      ctrl.current?.abort();
      ctrl.current = new AbortController();
      setLoading(true);
      try {
        const res = await fetch(`/api/v1/search?q=${encodeURIComponent(query)}&limit=12&locale=${locale}`, { signal: ctrl.current.signal });
        const json = await res.json();
        setHits(json.data?.hits ?? []);
      } catch {
        /* aborted or offline: keep previous results */
      } finally {
        setLoading(false);
      }
    }, DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [q, locale]);

  function remember(term: string) {
    const next = [term, ...readRecent().filter((r) => r !== term)].slice(0, 5);
    localStorage.setItem(RECENT_KEY, JSON.stringify(next));
    setRecent(next);
    void fetch(`/api/v1/search?q=${encodeURIComponent(term)}&limit=1&log=1&locale=${locale}`);
  }

  const suggestions = hits.slice(0, 5);

  return (
    <div className="container-luxe pb-24 pt-16 md:pb-36 md:pt-24">
      <form role="search" onSubmit={(e) => { e.preventDefault(); if (q.trim()) remember(q.trim()); }}>
        <label htmlFor={id} className="label-caps text-ink-60">{t("label")}</label>
        <input
          id={id}
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          autoFocus
          autoComplete="off"
          placeholder={t("placeholder")}
          aria-controls={`${id}-results`}
          className="display mt-4 w-full border-0 border-b border-ink bg-transparent pb-4 text-[44px] font-light placeholder:text-ink-30 focus:outline-none md:text-[72px]"
          data-testid="search-input"
        />
      </form>

      {!q.trim() && recent.length > 0 && (
        <div className="mt-10">
          <p className="label-caps text-ink-60">{t("recent")}</p>
          <ul className="mt-4 flex flex-wrap gap-3">
            {recent.map((r) => (
              <li key={r}>
                <button type="button" onClick={() => setQ(r)} className="rounded-full border border-line px-4 py-2 text-[13px] hover:border-ink">{r}</button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {q.trim() && suggestions.length > 0 && (
        <ul className="mt-8 flex flex-wrap gap-x-8 gap-y-2" aria-label={t("suggestions")}>
          {suggestions.map((h) => (
            <li key={h.slug}>
              <Link href={`/products/${h.slug}`} onClick={() => remember(q.trim())} className="link-hair text-[15px]">{h.title}</Link>
            </li>
          ))}
        </ul>
      )}

      <div id={`${id}-results`} aria-live="polite" aria-busy={loading} className="mt-16">
        {q.trim() && !loading && hits.length === 0 && <p className="text-ink-60">{t("noResults", { query: q.trim() })}</p>}
        {hits.length > 0 && (
          <>
            <p className="label-caps text-ink-60">{t("resultCount", { count: hits.length })}</p>
            <ul className="mt-8 grid grid-cols-2 gap-x-4 gap-y-12 md:grid-cols-3 md:gap-x-8 lg:grid-cols-4" data-testid="search-results">
              {hits.map((h) => (
                <li key={h.slug}>
                  <Link href={`/products/${h.slug}`} onClick={() => remember(q.trim())} className="group block">
                    <div className="aspect-[4/5] overflow-hidden bg-bone">
                      {h.image && (
                        // eslint-disable-next-line @next/next/no-img-element -- placeholder SVG thumbnail
                        <img src={h.image} alt={h.title} className="h-full w-full object-cover transition-transform duration-[var(--dur-slow)] group-hover:scale-[1.03]" loading="lazy" />
                      )}
                    </div>
                    <div className="mt-4 flex items-start justify-between gap-4">
                      <div>
                        <p className="font-display text-[20px] leading-tight">{h.title}</p>
                        {h.subtitle && <p className="mt-1 text-[13px] text-ink-60">{h.subtitle}</p>}
                      </div>
                      <Price amount={h.price} className="shrink-0 pt-1 text-[13px]" />
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </div>
  );
}
