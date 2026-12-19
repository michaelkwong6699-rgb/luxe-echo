import { ok } from "@/lib/http/api";
import { refreshSegment } from "@/modules/crm/segments";
import { adminRoute } from "@/modules/staff/route";

/** Recalculates a dynamic segment or takes a new snapshot of a static one. */
export const POST = adminRoute<{ id: string }>("crm", async (_req, { params, actor }) => ok({ members: await refreshSegment(params.id, actor) }));
