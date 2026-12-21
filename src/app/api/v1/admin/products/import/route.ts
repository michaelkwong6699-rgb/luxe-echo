import { fail, ok } from "@/lib/http/api";
import { importProductsCsv } from "@/modules/catalog/csv";
import { adminRoute } from "@/modules/staff/route";
import { MAX_CSV_BYTES } from "@/lib/csv";


/** Multipart: "file" (CSV) and "dryRun" ("true" to check without saving). */
export const POST = adminRoute("products", async (req, { actor }) => {
  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  if (!file || typeof file === "string") return fail(422, "validation_failed", "Choose a CSV file.");
  if (file.size > MAX_CSV_BYTES) return fail(413, "too_large", "The file is larger than 4 MB. Split it into smaller files.");
  const report = await importProductsCsv(await file.text(), { dryRun: form?.get("dryRun") === "true" }, actor);
  return ok(report, { status: report.errors.length ? 422 : 200 });
});
