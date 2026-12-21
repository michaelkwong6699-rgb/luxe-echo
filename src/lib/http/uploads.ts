import type { NextRequest } from "next/server";
import { z } from "zod";
import { STAGING_KEY_RE, StagedUploadError, deleteStagedUploads, readStagedUpload } from "@/lib/storage";
import { AdminError } from "./admin-error";

const stagedBody = z.looseObject({
  staged: z.array(z.object({ key: z.string().regex(STAGING_KEY_RE), name: z.string().trim().min(1).max(200) })).min(1).max(12),
});

export interface UploadRequest {
  files: File[];
  /** The other fields of the form or JSON body. */
  fields: Record<string, unknown>;
  /** Removes the staging copies once the files are stored (or refused). Call it in a finally block. */
  done: () => Promise<void>;
}

/**
 * Reads the files of an admin upload, sent either way:
 * - JSON `{ staged: [{ key, name }], ...fields }`: the browser already put the files on R2 under staging/
 *   with pre-signed URLs from /api/v1/admin/uploads (production on Vercel, whose functions accept at most
 *   4.5 MB per request). They are read back here and then checked exactly like posted files.
 * - multipart, field "files": development and the compose stack, where there is no R2.
 */
export async function readUploadRequest(req: NextRequest): Promise<UploadRequest> {
  if ((req.headers.get("content-type") ?? "").includes("application/json")) {
    const parsed = stagedBody.safeParse(await req.json().catch(() => null));
    if (!parsed.success) throw new AdminError("validation_failed", "Choose between 1 and 12 files.", 422);
    const { staged, ...fields } = parsed.data;
    const keys = staged.map((s) => s.key);
    try {
      const files = await Promise.all(staged.map(async (s) => new File([new Uint8Array(await readStagedUpload(s.key))], s.name)));
      return { files, fields, done: () => deleteStagedUploads(keys) };
    } catch (err) {
      await deleteStagedUploads(keys);
      if (err instanceof StagedUploadError) throw new AdminError(err.code === "too_large" ? "too_large" : "upload_missing", err.message, err.code === "too_large" ? 413 : 422);
      throw err;
    }
  }
  const form = await req.formData().catch(() => null);
  const files = (form?.getAll("files") ?? []).filter((f): f is File => typeof f !== "string");
  const fields: Record<string, unknown> = {};
  form?.forEach((v, k) => {
    if (k !== "files" && typeof v === "string") fields[k] = v;
  });
  return { files, fields, done: async () => undefined };
}
