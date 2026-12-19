import { ok, parseJson } from "@/lib/http/api";
import { scheduleCampaign, scheduleSchema, unscheduleCampaign } from "@/modules/crm/campaigns";
import { adminRoute } from "@/modules/staff/route";

type P = { id: string };

/** Schedules the send; an empty time means now (the worker picks it up within a minute). */
export const POST = adminRoute<P>("crm", async (req, { params, actor }) => {
  const parsed = await parseJson(req, scheduleSchema);
  if ("error" in parsed) return parsed.error;
  const c = await scheduleCampaign(params.id, parsed.data.at ? new Date(parsed.data.at) : null, actor);
  return ok({ id: c.id, scheduledAt: c.scheduledAt });
});

export const DELETE = adminRoute<P>("crm", async (_req, { params, actor }) => {
  await unscheduleCampaign(params.id, actor);
  return ok({ id: params.id });
});
