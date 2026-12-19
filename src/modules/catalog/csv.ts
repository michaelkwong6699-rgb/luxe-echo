import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { csvRecords, toCsv } from "@/lib/csv";
import { qcChecklist } from "./qc";
import { audit } from "../staff/audit";
import { catalogChanged, productSchema, variantSchema, type Actor } from "./admin";

/**
 * Product CSV, one row per variant (product columns repeat on each of its rows). Exporting and importing
 * the same file changes nothing (DESIGN.md §14). Import creates or updates products by slug and variants by
 * SKU; it never deletes. Media and the QC checklist are managed in the admin, not in the file.
 */
export const PRODUCT_CSV_COLUMNS = [
  "product_slug", "title", "subtitle", "status", "category", "collection_line", "material", "origin", "atelier",
  "craft_hours", "edition_size", "care_instructions", "seo_title", "seo_description", "description", "collections",
  "sku", "size", "color", "color_hex", "price", "compare_at_price", "cost", "stock", "low_stock_threshold", "weight_grams", "barcode", "measurements",
] as const;

const s = (v: unknown) => (v === null || v === undefined ? "" : String(v));

export async function exportProductsCsv() {
  const products = await db.product.findMany({
    orderBy: { slug: "asc" },
    include: { category: true, variants: { orderBy: [{ position: "asc" }, { sku: "asc" }] }, collections: { include: { collection: true } } },
  });
  const rows = products.flatMap((p) => {
    const product = [p.slug, p.title, p.subtitle, p.status, p.category.slug, p.collectionLine, p.material, p.origin, p.atelier, p.craftHours, p.editionSize, p.careInstructions, p.seoTitle, p.seoDescription, p.description, p.collections.map((c) => c.collection.slug).sort().join("|")];
    const variants = p.variants.length ? p.variants : [null];
    return variants.map((v) => [
      ...product.map(s),
      ...(v ? [v.sku, v.size, v.color, v.colorHex, v.price.toFixed(2), v.compareAtPrice?.toFixed(2), v.cost?.toFixed(2), v.stock, v.lowStockThreshold, v.weightGrams, v.barcode, JSON.stringify(v.measurements ?? {})] : Array(12).fill("")).map(s),
    ]);
  });
  return toCsv(PRODUCT_CSV_COLUMNS, rows);
}

export interface ImportReport {
  products: { created: number; updated: number; unchanged: number };
  variants: { created: number; updated: number; unchanged: number };
  errors: { row: number; message: string }[];
}

const nul = (v: string | undefined) => (v === undefined || v.trim() === "" ? null : v);

/** Validates the whole file first; writes only when every row is valid (and not a dry run). */
export async function importProductsCsv(text: string, opts: { dryRun: boolean }, actor: Actor): Promise<ImportReport> {
  const report: ImportReport = { products: { created: 0, updated: 0, unchanged: 0 }, variants: { created: 0, updated: 0, unchanged: 0 }, errors: [] };
  let parsed;
  try {
    parsed = csvRecords(text);
  } catch (err) {
    report.errors.push({ row: 0, message: String(err instanceof Error ? err.message : err) });
    return report;
  }
  const missing = ["product_slug", "title", "status", "category", "description", "sku", "price", "stock"].filter((c) => !parsed.header.includes(c));
  if (missing.length) {
    report.errors.push({ row: 1, message: `Missing columns: ${missing.join(", ")}` });
    return report;
  }
  const [categories, collections] = await Promise.all([db.category.findMany(), db.collection.findMany()]);
  const bySlug = new Map<string, { product: ReturnType<typeof productSchema.parse> & { categorySlug: string }; variants: ReturnType<typeof variantSchema.parse>[]; row: number }>();
  const skuSeen = new Map<string, number>();

  parsed.records.forEach((r, i) => {
    const row = i + 2;
    const cat = categories.find((c) => c.slug === r.category?.trim());
    if (!cat) return report.errors.push({ row, message: `Unknown category "${r.category}"` });
    const colSlugs = (r.collections ?? "").split("|").map((x) => x.trim()).filter(Boolean);
    const cols = colSlugs.map((slug) => collections.find((c) => c.slug === slug));
    if (cols.some((c) => !c)) return report.errors.push({ row, message: `Unknown collection in "${r.collections}"` });
    const p = productSchema.safeParse({
      title: r.title, slug: r.product_slug, subtitle: nul(r.subtitle), description: r.description, status: r.status, categoryId: cat.id,
      collectionLine: nul(r.collection_line), material: nul(r.material), origin: nul(r.origin), atelier: nul(r.atelier),
      craftHours: nul(r.craft_hours), editionSize: nul(r.edition_size), careInstructions: nul(r.care_instructions),
      seoTitle: nul(r.seo_title), seoDescription: nul(r.seo_description), qcChecklist: qcChecklist(cat.slug), collectionIds: cols.map((c) => c!.id),
    });
    if (!p.success) return report.errors.push({ row, message: p.error.issues.map((x) => `${x.path.join(".")}: ${x.message}`).join("; ") });
    // A product with no variants yet (a draft) exports as one row with the variant columns empty.
    const VARIANT_COLS = ["sku", "size", "color", "color_hex", "price", "compare_at_price", "cost", "stock", "low_stock_threshold", "weight_grams", "barcode"];
    if (VARIANT_COLS.every((c) => !r[c]?.trim()) && (!r.measurements?.trim() || r.measurements.trim() === "{}")) {
      const group = bySlug.get(p.data.slug);
      if (group) return report.errors.push({ row, message: `Row without a variant repeats ${p.data.slug} from row ${group.row}` });
      bySlug.set(p.data.slug, { product: { ...p.data, categorySlug: cat.slug }, variants: [], row });
      return;
    }
    let measurements: unknown = {};
    try {
      measurements = r.measurements?.trim() ? JSON.parse(r.measurements) : {};
    } catch {
      return report.errors.push({ row, message: "measurements must be JSON, e.g. {\"unit\":\"mm\",\"width\":300}" });
    }
    const v = variantSchema.safeParse({
      sku: r.sku, size: nul(r.size), color: nul(r.color), colorHex: nul(r.color_hex), price: r.price, compareAtPrice: nul(r.compare_at_price), cost: nul(r.cost),
      stock: r.stock, lowStockThreshold: r.low_stock_threshold?.trim() ? r.low_stock_threshold : 2, weightGrams: nul(r.weight_grams), barcode: nul(r.barcode), measurements,
    });
    if (!v.success) return report.errors.push({ row, message: v.error.issues.map((x) => `${x.path.join(".")}: ${x.message}`).join("; ") });
    if (skuSeen.has(v.data.sku)) return report.errors.push({ row, message: `SKU ${v.data.sku} also appears on row ${skuSeen.get(v.data.sku)}` });
    skuSeen.set(v.data.sku, row);
    const group = bySlug.get(p.data.slug);
    if (group) {
      if (JSON.stringify({ ...group.product, categorySlug: undefined }) !== JSON.stringify({ ...p.data, categorySlug: undefined })) {
        return report.errors.push({ row, message: `Product columns for ${p.data.slug} differ from row ${group.row}` });
      }
      group.variants.push(v.data);
    } else bySlug.set(p.data.slug, { product: { ...p.data, categorySlug: cat.slug }, variants: [v.data], row });
  });
  if (report.errors.length) return report;

  // SKUs must not belong to a different product.
  const owners = await db.variant.findMany({ where: { sku: { in: [...skuSeen.keys()] } }, include: { product: { select: { slug: true } } } });
  for (const o of owners) {
    const target = [...bySlug.entries()].find(([, g]) => g.variants.some((v) => v.sku === o.sku))![0];
    if (o.product.slug !== target) report.errors.push({ row: skuSeen.get(o.sku)!, message: `SKU ${o.sku} belongs to ${o.product.slug}` });
  }
  if (report.errors.length) return report;

  const run = async (tx: Prisma.TransactionClient) => {
    for (const [slug, g] of bySlug) {
      const { categorySlug: _c, collectionIds, qcChecklist: qc, ...fields } = g.product;
      const existing = await tx.product.findUnique({ where: { slug }, include: { variants: true, collections: true } });
      let productId: string;
      if (!existing) {
        const created = await tx.product.create({ data: { ...fields, qcChecklist: qc as Prisma.InputJsonValue, publishedAt: fields.status === "active" ? new Date() : null } });
        productId = created.id;
        await tx.collectionProduct.createMany({ data: collectionIds.map((collectionId) => ({ productId, collectionId, position: 9999 })) });
        report.products.created++;
      } else {
        productId = existing.id;
        const same = Object.entries(fields).every(([k, v]) => JSON.stringify((existing as Record<string, unknown>)[k] ?? null) === JSON.stringify(v ?? null))
          && JSON.stringify(existing.collections.map((c) => c.collectionId).sort()) === JSON.stringify([...collectionIds].sort());
        if (same) report.products.unchanged++;
        else {
          await tx.product.update({ where: { id: productId }, data: fields });
          await tx.collectionProduct.deleteMany({ where: { productId, collectionId: { notIn: collectionIds } } });
          const have = existing.collections.map((c) => c.collectionId);
          const add = collectionIds.filter((id) => !have.includes(id));
          if (add.length) await tx.collectionProduct.createMany({ data: add.map((collectionId) => ({ productId, collectionId, position: 9999 })) });
          report.products.updated++;
        }
      }
      const current = existing?.variants ?? [];
      for (const [i, v] of g.variants.entries()) {
        const data = {
          size: v.size, color: v.color, colorHex: v.colorHex, price: new Prisma.Decimal(v.price), compareAtPrice: v.compareAtPrice ? new Prisma.Decimal(v.compareAtPrice) : null,
          cost: v.cost ? new Prisma.Decimal(v.cost) : null, stock: v.stock, lowStockThreshold: v.lowStockThreshold, weightGrams: v.weightGrams, barcode: v.barcode,
          measurements: v.measurements as Prisma.InputJsonValue,
        };
        const prev = current.find((c) => c.sku === v.sku);
        if (!prev) {
          const created = await tx.variant.create({ data: { ...data, sku: v.sku, productId, currency: "USD", position: current.length + i } });
          if (v.stock) await tx.inventoryMovement.create({ data: { variantId: created.id, delta: v.stock, reason: "csv_import" } });
          report.variants.created++;
          continue;
        }
        const same = Object.entries(data).every(([k, val]) => JSON.stringify((prev as Record<string, unknown>)[k] ?? null) === JSON.stringify(val ?? null));
        if (same) { report.variants.unchanged++; continue; }
        await tx.variant.update({ where: { id: prev.id }, data });
        if (prev.stock !== v.stock) await tx.inventoryMovement.create({ data: { variantId: prev.id, delta: v.stock - prev.stock, reason: "csv_import" } });
        report.variants.updated++;
      }
    }
    await audit({ actorId: actor.id, action: "product.csv_imported", entity: "product", diff: { products: report.products, variants: report.variants } as unknown as Prisma.InputJsonValue, ip: actor.ip }, tx);
  };

  if (opts.dryRun) {
    // Run the import in a transaction and roll it back, so the counts are exact.
    await db.$transaction(async (tx) => { await run(tx); throw new DryRun(); }, { timeout: 60_000 }).catch((e) => { if (!(e instanceof DryRun)) throw e; });
    return report;
  }
  await db.$transaction(run, { timeout: 60_000 });
  await catalogChanged();
  return report;
}

class DryRun extends Error {}
