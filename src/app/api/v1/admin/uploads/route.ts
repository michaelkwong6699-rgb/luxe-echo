import { z } from "zod";
import { fail, ok, parseJson } from "@/lib/http/api";
import { MAX_UPLOAD_BYTES, createStagedUpload, directUploadsEnabled, serverUploadLimit } from "@/lib/storage";
import { adminRoute } from "@/modules/staff/route";

const body = z.object({
  files: z.array(z.object({ name: z.string().max(200), size: z.number().int().min(1), type: z.string().max(100) })).min(1).max(12),
});

/**
 * Pre-signed R2 URLs for up to 12 files, valid ten minutes. The browser PUTs each file to its URL and then
 * posts the keys to the upload endpoint (product media or QC photographs), which checks the bytes.
 * 409 direct_upload_off: no R2 configured (development, or Vercel Blob in the beta), so the browser posts the
 * files instead; on Vercel that is refused up front (413) when they would pass its 4.5 MB request limit.
 */
export const POST = adminRoute(["products", "media", "qc"], async (req) => {
  const parsed = await parseJson(req, body);
  if ("error" in parsed) return parsed.error;
  const big = parsed.data.files.find((f) => f.size > MAX_UPLOAD_BYTES);
  if (big) return fail(413, "too_large", `${big.name} is larger than 20 MB.`);
  if (!directUploadsEnabled()) {
    // Through our server on Vercel (the beta's Vercel Blob storage), one request must stay under 4.5 MB.
    const limit = serverUploadLimit();
    const total = parsed.data.files.reduce((a, f) => a + f.size, 0);
    if (limit && total > limit) return fail(413, "too_large", `On this site one upload can be at most ${limit / 1_000_000} MB in all. Upload fewer or smaller files at a time.`);
    return fail(409, "direct_upload_off", "Direct uploads are not configured here; send the files to the server.");
  }
  return ok({ uploads: parsed.data.files.map(() => createStagedUpload()!) });
});
