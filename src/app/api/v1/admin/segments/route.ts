import { ok, parseJson } from "@/lib/http/api";
import { createSegment, listSegments, segmentInputSchema } from "@/modules/crm/segments";
import { adminRoute } from "@/modules/staff/route";

export const GET = adminRoute("crm", async () => ok(await listSegments()));

export const POST = adminRoute("crm", async (req, { actor }) => {
  const parsed = await parseJson(req, segmentInputSchema);
  if ("error" in parsed) return parsed.error;
  const s = await createSegment(parsed.data, actor);
  return ok({ id: s.id }, { status: 201 });
});
