import { fail, ok } from "@/lib/http/api";
import { importCustomersCsv } from "@/modules/customers/admin";
import { adminRoute } from "@/modules/staff/route";

/** Multipart: "file" (CSV) and "dryRun" ("true" to check without saving). */
export const POST = adminRoute("customers", async (req, { actor }) => {
  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  if (!file || typeof file === "string") return fail(422, "validation_failed", "Choose a CSV file.");
  if (file.size > 5 * 1024 * 1024) return fail(413, "too_large", "The file is larger than 5 MB.");
  const report = await importCustomersCsv(await file.text(), { dryRun: form?.get("dryRun") === "true" }, actor);
  return ok(report, { status: report.errors.length ? 422 : 200 });
});
