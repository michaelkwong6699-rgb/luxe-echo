"use client";

import { useEffect, useMemo, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { cn } from "@/lib/utils";

const DAYS = 7;
const ymd = (d: Date) => d.toISOString().slice(0, 10);

/** Free slots for a week at a time, shown in the client's own time zone. */
export function SlotPicker({ value, onChange, refreshKey = 0 }: { value: string; onChange: (iso: string) => void; refreshKey?: number }) {
  const t = useTranslations("care.appointment");
  const locale = useLocale();
  const zone = useMemo(() => Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC", []);
  const [offset, setOffset] = useState(0);
  const [slots, setSlots] = useState<string[] | null>(null);

  useEffect(() => {
    let live = true;
    setSlots(null);
    const from = ymd(new Date(Date.now() + offset * 86_400_000));
    fetch(`/api/v1/appointments/slots?from=${from}&days=${DAYS}`)
      .then((r) => r.json())
      .then((j) => { if (live) setSlots(j.data?.slots ?? []); })
      .catch(() => { if (live) setSlots([]); });
    return () => { live = false; };
  }, [offset, refreshKey]);

  const groups = useMemo(() => {
    const day = new Intl.DateTimeFormat(locale, { timeZone: zone, weekday: "long", day: "numeric", month: "long" });
    const key = new Intl.DateTimeFormat("en-CA", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit" });
    const map = new Map<string, { label: string; slots: string[] }>();
    for (const s of slots ?? []) {
      const k = key.format(new Date(s));
      if (!map.has(k)) map.set(k, { label: day.format(new Date(s)), slots: [] });
      map.get(k)!.slots.push(s);
    }
    return [...map.values()];
  }, [slots, locale, zone]);
  const time = new Intl.DateTimeFormat(locale, { timeZone: zone, hour: "2-digit", minute: "2-digit" });

  return (
    <fieldset className="mt-4">
      <legend className="sr-only">{t("chooseTime")}</legend>
      <p className="text-[13px] text-ink-60">{t("timesIn", { zone: zone.replace(/_/g, " ") })}</p>
      <div className="mt-6 space-y-8" data-testid="slot-picker" aria-busy={slots === null}>
        {slots === null && <p className="text-[14px] text-ink-60">…</p>}
        {slots && !groups.length && <p className="text-[14px] text-ink-60">{t("noSlots")}</p>}
        {groups.map((g) => (
          <div key={g.label}>
            <p className="label-caps">{g.label}</p>
            <div className="mt-3 flex flex-wrap gap-2">
              {g.slots.map((s) => (
                <button key={s} type="button" aria-pressed={value === s} onClick={() => onChange(s)} data-testid="slot"
                  className={cn("h-10 min-w-20 border px-3 text-[14px] tabular-nums transition-colors", value === s ? "border-ink bg-ink text-paper" : "border-line hover:border-ink")}>
                  {time.format(new Date(s))}
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>
      <div className="mt-8 flex gap-6 text-[13px]">
        <button type="button" className="link-hair disabled:opacity-30" disabled={offset === 0} onClick={() => setOffset((o) => Math.max(0, o - DAYS))}>{t("earlier")}</button>
        <button type="button" className="link-hair disabled:opacity-30" disabled={offset >= 77} onClick={() => setOffset((o) => o + DAYS)} data-testid="slots-later">{t("later")}</button>
      </div>
    </fieldset>
  );
}

export function useWhen() {
  const locale = useLocale();
  return (iso: string, zone?: string) => new Intl.DateTimeFormat(locale, { timeZone: zone ?? Intl.DateTimeFormat().resolvedOptions().timeZone, dateStyle: "full", timeStyle: "short" }).format(new Date(iso));
}
