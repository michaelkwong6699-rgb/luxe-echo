import { fail, ok, parseJson } from "@/lib/http/api";
import { readUploadRequest } from "@/lib/http/uploads";
import { addProductMedia, mediaUpdateSchema, updateProductMedia } from "@/modules/catalog/media-admin";
import { adminRoute } from "@/modules/staff/route";

type P = { id: string };

/** Up to 12 images or films of at most 20 MB each: staged on R2 (JSON) or multipart, field "files". */
export const POST = adminRoute<P>(["products", "media"], async (req, { params, actor }) => {
  const upload = await readUploadRequest(req);
  try {
    if (!upload.files.length) return fail(422, "validation_failed", "Choose at least one image.");
    if (upload.files.length > 12) return fail(422, "validation_failed", "Upload at most 12 images at a time.");
    return ok({ added: await addProductMedia(params.id, upload.files, actor) }, { status: 201 });
  } finally {
    await upload.done();
  }
});

export const PATCH = adminRoute<P>(["products", "media"], async (req, { params, actor }) => {
  const parsed = await parseJson(req, mediaUpdateSchema);
  if ("error" in parsed) return parsed.error;
  await updateProductMedia(params.id, parsed.data, actor);
  return ok({ saved: true });
});
