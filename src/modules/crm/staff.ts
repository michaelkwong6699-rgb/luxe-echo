import { db } from "@/lib/db";

/** Active staff for owner and assignee pickers. */
export const activeStaff = () => db.staffUser.findMany({ where: { active: true }, orderBy: [{ name: "asc" }, { email: "asc" }], select: { id: true, name: true, email: true, role: true } });

/** "3d", "5h", "12m": how long ago, for time-in-stage and queue ages. */
export function ago(from: Date, now = new Date()) {
  const m = Math.max(0, Math.round((now.getTime() - from.getTime()) / 60_000));
  if (m < 60) return `${m}m`;
  const h = Math.round(m / 60);
  return h < 48 ? `${h}h` : `${Math.round(h / 24)}d`;
}
