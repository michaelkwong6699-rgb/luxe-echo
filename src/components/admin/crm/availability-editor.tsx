"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Panel, inputCls, labelCls } from "@/components/admin/ui";
import { adminFetch } from "@/components/admin/fetch";
import { Notice, useRunner } from "./shared";

const DAYS = [["mon", "Monday"], ["tue", "Tuesday"], ["wed", "Wednesday"], ["thu", "Thursday"], ["fri", "Friday"], ["sat", "Saturday"], ["sun", "Sunday"]] as const;
type Day = (typeof DAYS)[number][0];
type Range = { start: string; end: string };
interface Availability { timeZone: string; slotMinutes: number; capacity: number; leadHours: number; horizonDays: number; hours: Record<Day, Range[]> }

const ZONES = ["Europe/Paris", "Europe/London", "Europe/Milan", "Europe/Madrid", "Europe/Berlin", "Europe/Zurich", "America/New_York", "America/Los_Angeles", "Asia/Dubai", "Asia/Hong_Kong", "Asia/Singapore", "Asia/Tokyo", "Australia/Sydney"];

export function AvailabilityEditor({ initial }: { initial: Availability }) {
  const [v, setV] = useState(initial);
  const { busy, msg, run } = useRunner();
  const num = (k: "slotMinutes" | "capacity" | "leadHours" | "horizonDays") => ({ value: v[k], onChange: (e: { target: { value: string } }) => setV({ ...v, [k]: Number(e.target.value) }) });
  const setDay = (d: Day, ranges: Range[]) => setV({ ...v, hours: { ...v.hours, [d]: ranges } });
  return (
    <form className="space-y-8" onSubmit={async (e) => { e.preventDefault(); await run(() => adminFetch("/api/v1/admin/appointments/availability", "PUT", v), "Saved."); }}>
      <Panel title="Rules">
        <div className="grid gap-4 md:grid-cols-5">
          <label><span className={labelCls}>Time zone</span><select className={inputCls} value={v.timeZone} onChange={(e) => setV({ ...v, timeZone: e.target.value })}>{[...new Set([v.timeZone, ...ZONES])].map((z) => <option key={z}>{z}</option>)}</select></label>
          <label><span className={labelCls}>Slot length</span><select className={inputCls} {...num("slotMinutes")}>{[20, 30, 45, 60].map((n) => <option key={n} value={n}>{n} minutes</option>)}</select></label>
          <label><span className={labelCls}>Advisors per slot</span><input type="number" min={1} max={10} className={inputCls} {...num("capacity")} /></label>
          <label><span className={labelCls}>Notice (hours)</span><input type="number" min={0} max={168} className={inputCls} {...num("leadHours")} /></label>
          <label><span className={labelCls}>Bookable ahead (days)</span><input type="number" min={1} max={90} className={inputCls} {...num("horizonDays")} /></label>
        </div>
      </Panel>
      <Panel title="Weekly hours">
        <div className="space-y-3">
          {DAYS.map(([d, label]) => (
            <div key={d} className="grid items-center gap-3 md:grid-cols-[140px_1fr]">
              <span className="text-[14px]">{label}</span>
              <div className="flex flex-wrap items-center gap-3">
                {v.hours[d].map((r, i) => (
                  <span key={i} className="flex items-center gap-1">
                    <input aria-label={`${label} opens`} type="time" className={`${inputCls} w-28`} value={r.start} onChange={(e) => setDay(d, v.hours[d].map((x, j) => (j === i ? { ...x, start: e.target.value } : x)))} />
                    <span className="text-ink-60">–</span>
                    <input aria-label={`${label} closes`} type="time" className={`${inputCls} w-28`} value={r.end} onChange={(e) => setDay(d, v.hours[d].map((x, j) => (j === i ? { ...x, end: e.target.value } : x)))} />
                    <button type="button" aria-label="Remove hours" className="px-1 text-ink-60 hover:text-ink" onClick={() => setDay(d, v.hours[d].filter((_, j) => j !== i))}>×</button>
                  </span>
                ))}
                {!v.hours[d].length && <span className="text-[13px] text-ink-60">Closed</span>}
                {v.hours[d].length < 4 && <button type="button" className="link-hair text-[13px]" onClick={() => setDay(d, [...v.hours[d], { start: "10:00", end: "13:00" }])}>Add hours</button>}
              </div>
            </div>
          ))}
        </div>
      </Panel>
      <div className="flex items-center gap-4"><Button size="sm" disabled={busy} data-testid="availability-save">Save</Button><Notice msg={msg} /></div>
    </form>
  );
}
