import { z } from "zod";
import { fail, ok, parseJson } from "@/lib/http/api";
import { addQcPhotos, removeQcPhoto } from "@/modules/orders/admin";
import { adminRoute } from "@/modules/staff/route";

type P = { id: string };

/** Multipart: "orderItemId" and "files" (up to 12 JPEG, PNG or WebP images). */
export const POST = adminRoute<P>("qc", async (req, { params, actor }) => {
  const form = await req.formData().catch(() => null);
  const itemId = z.uuid().safeParse(form?.get("orderItemId"));
  const files = (form?.getAll("files") ?? []).filter((f): f is File => typeof f !== "string");
  if (!itemId.success) return fail(422, "validation_failed", "Choose the piece the photographs belong to.");
  if (!files.length || files.length > 12) return fail(422, "validation_failed", "Choose between 1 and 12 images.");
  return ok({ added: await addQcPhotos(params.id, itemId.data, files, actor) }, { status: 201 });
});

export const DELETE = adminRoute<P>("qc", async (req, { params, actor }) => {
  const parsed = await parseJson(req, z.object({ orderItemId: z.uuid(), url: z.string().min(1).max(500) }));
  if ("error" in parsed) return parsed.error;
  await removeQcPhoto(params.id, parsed.data.orderItemId, parsed.data.url, actor);
  return ok({ removed: true });
});
