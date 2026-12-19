/**
 * Time-zone arithmetic with Intl only (no dependency): Client Care hours are kept in the house's zone,
 * clients see times in theirs.
 */

/** Offset of `tz` from UTC at `date`, in milliseconds (positive east of Greenwich). */
export function tzOffsetMs(date: Date, tz: string): number {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" }).formatToParts(date);
  const get = (t: string) => Number(parts.find((p) => p.type === t)!.value);
  const asUtc = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"), get("second"));
  return asUtc - (date.getTime() - date.getMilliseconds());
}

/** The instant at which the wall clock in `tz` reads `date` `time` (YYYY-MM-DD, HH:mm). */
export function zonedToUtc(date: string, time: string, tz: string): Date {
  const [y, m, d] = date.split("-").map(Number) as [number, number, number];
  const [hh, mm] = time.split(":").map(Number) as [number, number];
  const guess = Date.UTC(y, m - 1, d, hh, mm);
  let t = guess - tzOffsetMs(new Date(guess), tz);
  // A second pass settles instants next to a daylight-saving change.
  t = guess - tzOffsetMs(new Date(t), tz);
  return new Date(t);
}

/** Calendar date (YYYY-MM-DD) and weekday (0 = Sunday) of an instant in `tz`. */
export function zonedDate(date: Date, tz: string) {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", weekday: "short" }).formatToParts(date);
  const get = (t: string) => parts.find((p) => p.type === t)!.value;
  const day = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(get("weekday"));
  return { ymd: `${get("year")}-${get("month")}-${get("day")}`, weekday: day };
}

export function addDays(ymd: string, n: number) {
  const [y, m, d] = ymd.split("-").map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

export const isTimeZone = (tz: string) => {
  try {
    new Intl.DateTimeFormat("en", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
};

/** "Tuesday 22 December 2026, 15:00 (Europe/Paris)" */
export function formatWhen(date: Date, tz: string, locale = "en") {
  const zone = isTimeZone(tz) ? tz : "UTC";
  const s = new Intl.DateTimeFormat(locale, { timeZone: zone, weekday: "long", day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(date);
  return `${s} (${zone.replace(/_/g, " ")})`;
}
