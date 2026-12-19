import { ok } from "@/lib/http/api";
import { removeProductMedia } from "@/modules/catalog/media-admin";
import { adminRoute } from "@/modules/staff/route";

export const DELETE = adminRoute<{ id: string; mediaId: string }>(["products", "media"], async (_req, { params, actor }) => {
  await removeProductMedia(params.id, params.mediaId, actor);
  return ok({ removed: true });
});
