import { catalogOptions } from "@/modules/catalog/admin";
import { qcChecklist } from "@/modules/catalog/qc";

/** Categories, collections and the QC template of each category, for the product form. */
export async function productFormOptions() {
  const { categories, collections } = await catalogOptions();
  const qcTemplates = Object.fromEntries(categories.map((c) => [c.id, qcChecklist(c.slug)]));
  return { categories, collections, qcTemplates };
}
