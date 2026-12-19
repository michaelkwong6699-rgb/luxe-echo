import { db } from "@/lib/db";
import { TRIGGERS } from "./automations";

/** Choices for the automation editor. Only static segments accept clients from an automation. */
export async function automationOptions() {
  const [segments, categories] = await Promise.all([
    db.segment.findMany({ where: { isDynamic: false }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    db.category.findMany({ orderBy: { position: "asc" }, select: { slug: true, name: true } }),
  ]);
  return { segments, categories, triggers: Object.entries(TRIGGERS).map(([value, label]) => ({ value, label })) };
}
