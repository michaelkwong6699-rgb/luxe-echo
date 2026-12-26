/**
 * Scheduled maintenance tasks (DESIGN.md §7.4). The worker runs them through BullMQ job schedulers; where
 * there is no Redis and so no worker (the Vercel-only beta), Vercel Cron calls /api/cron/<group> instead.
 * Every task works from database state, not from when it last ran, so a slower cadence only delays it.
 */
import { expireUnpaidOrders } from "../orders/service";
import { dispatchDueCampaigns } from "../crm/campaigns";
import { abandonedBags, aftercareReminders, reviewRequests } from "../crm/lifecycle";
import { recalcRfm } from "../crm/rfm";
import { recalcDynamicSegments } from "../crm/segments";
import { escalateOverdueTickets } from "../crm/tickets";
import { sendAppointmentReminders } from "../crm/appointments";
import { runDueAutomations } from "../crm/automations";
import { applyRetention } from "../customers/privacy";
import { checkPaymentHealth } from "../payments/health";
import { sweepRateLimits } from "@/lib/security/rate-limit";

/** Each returns a count or summary worth logging (0 is silent). */
export const SCHEDULED_TASKS: Record<string, () => Promise<number | string>> = {
  "expire-unpaid-orders": () => expireUnpaidOrders(),
  "campaign-dispatch": () => dispatchDueCampaigns(),
  "abandoned-bag": () => abandonedBags(),
  "appointment-reminders": () => sendAppointmentReminders(),
  "ticket-escalation": () => escalateOverdueTickets(),
  "automation-sweep": () => runDueAutomations(),
  async "payment-health"() {
    const r = await checkPaymentHealth();
    return `payments ${r.failed}/${r.total} failed${r.alert ? " (alert)" : ""}`;
  },
  async "crm-daily"() {
    const changed = await recalcRfm();
    const segments = await recalcDynamicSegments();
    const reviews = await reviewRequests();
    const aftercare = await aftercareReminders();
    const retained = await applyRetention();
    const counters = await sweepRateLimits();
    return `rfm ${changed}, segments ${segments}, review requests ${reviews}, aftercare ${aftercare}, tickets past retention ${retained}, rate-limit rows swept ${counters}`;
  },
};

/** Worker cadence (BullMQ job schedulers). upsertJobScheduler is idempotent, so restarts do not duplicate them. */
export const WORKER_SCHEDULES: [string, { every: number } | { pattern: string; tz: string }][] = [
  ["expire-unpaid-orders", { every: 5 * 60_000 }],
  ["campaign-dispatch", { every: 60_000 }],
  ["abandoned-bag", { every: 15 * 60_000 }],
  ["appointment-reminders", { every: 15 * 60_000 }],
  ["ticket-escalation", { every: 5 * 60_000 }],
  ["automation-sweep", { every: 5 * 60_000 }],
  ["payment-health", { every: 15 * 60_000 }],
  ["crm-daily", { pattern: "0 3 * * *", tz: "UTC" }],
];

/**
 * Vercel Cron groups (vercel.json). Hourly rather than every few minutes so the beta's serverless database
 * can scale to zero between runs; with a worker these never run (the route answers 409).
 */
export const CRON_GROUPS: Record<string, string[]> = {
  hourly: ["expire-unpaid-orders", "campaign-dispatch", "abandoned-bag", "appointment-reminders", "ticket-escalation", "automation-sweep", "payment-health"],
  daily: ["crm-daily"],
};
