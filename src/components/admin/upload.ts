"use client";

import { adminFetch, type AdminResult } from "./fetch";

/**
 * Sends admin uploads (product media, QC photographs). With R2 configured the files go straight from the
 * browser to R2 through pre-signed URLs and only their keys reach our server, because serverless functions
 * on Vercel accept at most 4.5 MB per request. Without R2 (development) they are posted as multipart.
 */
export async function sendUploads<T>(endpoint: string, files: File[], fields: Record<string, string> = {}): Promise<AdminResult<T>> {
  const signed = await adminFetch<{ uploads: { key: string; url: string }[] }>("/api/v1/admin/uploads", "POST", {
    files: files.map((f) => ({ name: f.name, size: f.size, type: f.type })),
  });
  if (!signed.ok && signed.error?.code === "direct_upload_off") {
    const fd = new FormData();
    for (const [k, v] of Object.entries(fields)) fd.set(k, v);
    for (const f of files) fd.append("files", f);
    return adminFetch<T>(endpoint, "POST", fd);
  }
  if (!signed.ok || !signed.data) return { ok: false, error: signed.error };
  const uploads = signed.data.uploads;
  try {
    const results = await Promise.all(uploads.map((u, i) => fetch(u.url, { method: "PUT", body: files[i] })));
    const failed = results.findIndex((r) => !r.ok);
    if (failed >= 0) return { ok: false, error: { code: "upload_failed", message: `${files[failed]!.name} could not be uploaded (${results[failed]!.status}). Please try again.` } };
  } catch {
    return { ok: false, error: { code: "network", message: "The upload was interrupted. Please try again." } };
  }
  return adminFetch<T>(endpoint, "POST", { ...fields, staged: uploads.map((u, i) => ({ key: u.key, name: files[i]!.name })) });
}
