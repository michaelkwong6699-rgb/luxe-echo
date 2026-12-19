import { ok, parseJson } from "@/lib/http/api";
import { paymentSettingsSchema } from "@/modules/payments/config";
import { paymentSettingsView, resetPaymentSettings, savePaymentSettings } from "@/modules/settings/admin";
import { adminRoute } from "@/modules/staff/route";

export const GET = adminRoute("settings", async () => ok(await paymentSettingsView()));

export const PUT = adminRoute("settings", async (req, { actor }) => {
  const parsed = await parseJson(req, paymentSettingsSchema);
  if ("error" in parsed) return parsed.error;
  await savePaymentSettings(parsed.data, actor);
  return ok(await paymentSettingsView());
});

/** Back to the environment's settings. */
export const DELETE = adminRoute("settings", async (_req, { actor }) => {
  await resetPaymentSettings(actor);
  return ok(await paymentSettingsView());
});
