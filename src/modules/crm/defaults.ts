/** CRM defaults with no server imports, shared by the services and the seed. */

/** Response targets in calendar hours by priority (1 urgent … 4 low). */
export const SLA_HOURS: Record<number, number> = { [1]: 1, [2]: 4, [3]: 24, [4]: 48 };
export const slaDue = (priority: number, from = new Date()) => new Date(from.getTime() + (SLA_HOURS[priority] ?? 24) * 3_600_000);

/** House opening hours for Client Care appointments until the team saves its own. */
export const DEFAULT_AVAILABILITY = {
  timeZone: "Europe/Paris", slotMinutes: 30, capacity: 1, leadHours: 24, horizonDays: 28,
  hours: { sun: [], mon: [{ start: "10:00", end: "18:00" }], tue: [{ start: "10:00", end: "18:00" }], wed: [{ start: "10:00", end: "18:00" }], thu: [{ start: "10:00", end: "18:00" }], fri: [{ start: "10:00", end: "18:00" }], sat: [{ start: "11:00", end: "16:00" }] },
} satisfies { timeZone: string; slotMinutes: number; capacity: number; leadHours: number; horizonDays: number; hours: Record<"sun" | "mon" | "tue" | "wed" | "thu" | "fri" | "sat", { start: string; end: string }[]> };

export const AVAILABILITY_KEY = "appointments.availability";
