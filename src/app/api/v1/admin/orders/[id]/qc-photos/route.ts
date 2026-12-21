import { z } from "zod";
import { fail, ok, parseJson } from "@/lib/http/api";
import { readUploadRequest } from "@/lib/http/uploads";
import { addQcPhotos, removeQcPhoto } from "@/modules/orders/admin";
import { adminRoute } from "@/modules/staff/route";

type P = { id: string };

/** "orderItemId" and up to 12 JPEG, PNG or WebP images: staged on R2 (JSON) or multipart, field "files". */
export const POST = adminRoute<P>("qc", async (req, { params, actor }) => {
  const upload = await readUploadRequest(req);
  try {
    const itemId = z.uuid().safeParse(upload.fields.orderItemId);
    if (!itemId.success) return fail(422, "validation_failed", "Choose the piece the photographs belong to.");
    if (!upload.files.length || upload.files.length > 12) return fail(422, "validation_failed", "Choose between 1 and 12 images.");
    return ok({ added: await addQcPhotos(params.id, itemId.data, upload.files, actor) }, { status: 201 });
  } finally {
    await upload.done();
  }
});

export const DELETE = adminRoute<P>("qc", async (req, { params, actor }) => {
  const parsed = await parseJson(req, z.object({ orderItemId: z.uuid(), url: z.string().min(1).max(500) }));
  if ("error" in parsed) return parsed.error;
  await removeQcPhoto(params.id, parsed.data.orderItemId, parsed.data.url, actor);
  return ok({ removed: true });
});
