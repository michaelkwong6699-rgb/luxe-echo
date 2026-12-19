import { ok, parseJson } from "@/lib/http/api";
import { deleteSegment, getSegment, segmentInputSchema, segmentMembers, updateSegment } from "@/modules/crm/segments";
import { adminRoute } from "@/modules/staff/route";

type P = { id: string };

export const GET = adminRoute<P>("crm", async (req, { params }) => {
  const page = Math.max(1, Number(req.nextUrl.searchParams.get("page") ?? 1) || 1);
  return ok({ ...(await getSegment(params.id)), members: await segmentMembers(params.id, page) });
});

export const PUT = adminRoute<P>("crm", async (req, { params, actor }) => {
  const parsed = await parseJson(req, segmentInputSchema);
  if ("error" in parsed) return parsed.error;
  await updateSegment(params.id, parsed.data, actor);
  return ok({ id: params.id });
});

export const DELETE = adminRoute<P>("crm", async (_req, { params, actor }) => {
  await deleteSegment(params.id, actor);
  return ok({ id: params.id });
});
