import { fail, ok, parseJson } from "@/lib/http/api";
import { addProductMedia, mediaUpdateSchema, updateProductMedia } from "@/modules/catalog/media-admin";
import { adminRoute } from "@/modules/staff/route";

type P = { id: string };

/** Multipart upload, field "files", up to 12 images of at most 20 MB each. */
export const POST = adminRoute<P>(["products", "media"], async (req, { params, actor }) => {
  const form = await req.formData().catch(() => null);
  const files = (form?.getAll("files") ?? []).filter((f): f is File => typeof f !== "string");
  if (!files.length) return fail(422, "validation_failed", "Choose at least one image.");
  if (files.length > 12) return fail(422, "validation_failed", "Upload at most 12 images at a time.");
  return ok({ added: await addProductMedia(params.id, files, actor) }, { status: 201 });
});

export const PATCH = adminRoute<P>(["products", "media"], async (req, { params, actor }) => {
  const parsed = await parseJson(req, mediaUpdateSchema);
  if ("error" in parsed) return parsed.error;
  await updateProductMedia(params.id, parsed.data, actor);
  return ok({ saved: true });
});
