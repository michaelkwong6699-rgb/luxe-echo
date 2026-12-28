import { Prisma, type ProductStatus } from "@prisma/client";
import { z } from "zod";
import { db } from "@/lib/db";
import { invalidateCatalog } from "@/lib/cache";
import { revalidateCatalogPages } from "@/lib/revalidate";
import { logger } from "@/lib/logger";
import { getQueue, queueAvailable, QUEUES } from "@/lib/queue";
import { audit, changes } from "../staff/audit";

/** Admin catalogue operations (DESIGN.md §9: products, variants, media, QC template, CSV). */
export interface Actor {
  id: string;
  ip: string | null;
}

const money = z.string().trim().regex(/^\d{1,10}(\.\d{1,2})?$/, "Use an amount like 1250 or 1250.00");
const optText = (max: number) => z.string().trim().max(max).nullish().transform((v) => (v ? v : null));
const optInt = z.coerce.number().int().min(0).max(1_000_000).nullish().transform((v) => (v === undefined || v === null || Number.isNaN(v) ? null : v));

export const qcItemSchema = z.object({ id: z.number().int().positive(), label: z.string().trim().min(1).max(160) });

export const productSchema = z.object({
  title: z.string().trim().min(1).max(120),
  slug: z.string().trim().toLowerCase().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Lowercase letters, numbers and hyphens only").max(80),
  subtitle: optText(160),
  description: z.string().trim().min(1).max(5000),
  status: z.enum(["draft", "active", "archived"]),
  categoryId: z.uuid(),
  collectionLine: optText(80),
  material: optText(300),
  origin: optText(160),
  atelier: optText(160),
  craftHours: optInt,
  editionSize: optInt,
  careInstructions: optText(1000),
  seoTitle: optText(70),
  seoDescription: optText(160),
  qcChecklist: z.array(qcItemSchema).min(1).max(60),
  collectionIds: z.array(z.uuid()).max(20).default([]),
});
export type ProductInput = z.infer<typeof productSchema>;

export const variantSchema = z.object({
  id: z.uuid().optional(),
  sku: z.string().trim().toUpperCase().regex(/^[A-Z0-9][A-Z0-9-]{1,63}$/, "Letters, numbers and hyphens"),
  size: optText(20),
  color: optText(40),
  colorHex: z.string().trim().regex(/^#[0-9a-fA-F]{6}$/).nullish().or(z.literal("")).transform((v) => v || null),
  price: money,
  compareAtPrice: money.nullish().or(z.literal("")).transform((v) => v || null),
  cost: money.nullish().or(z.literal("")).transform((v) => v || null),
  stock: z.coerce.number().int().min(0).max(100_000),
  lowStockThreshold: z.coerce.number().int().min(0).max(1000).default(2),
  weightGrams: optInt,
  barcode: optText(64),
  measurements: z.record(z.string(), z.union([z.string(), z.number()])).default({}),
});
export type VariantInput = z.infer<typeof variantSchema>;

import { AdminError as CatalogAdminError } from "@/lib/http/admin-error";
export { CatalogAdminError };

/** After any catalogue write: drop cached pages now, reindex search after 30 s of quiet (DESIGN.md §7.4). */
export async function catalogChanged() {
  await invalidateCatalog();
  revalidateCatalogPages();
  if (!queueAvailable()) return; // Vercel-only beta: no queue and no Meilisearch; search reads the database
  try {
    const q = getQueue(QUEUES.search);
    const existing = await q.getJob("admin-reindex");
    if (existing && (await existing.isDelayed())) await existing.remove();
    await q.add("reindex", {}, { jobId: "admin-reindex", delay: 30_000, removeOnComplete: true, removeOnFail: 50 });
  } catch (err) {
    logger.warn("search.reindex_queue_failed", { err: String(err) });
  }
}

export async function listProducts(opts: { q?: string; status?: ProductStatus; page: number; perPage?: number }) {
  const perPage = opts.perPage ?? 25;
  const where: Prisma.ProductWhereInput = {
    ...(opts.status && { status: opts.status }),
    ...(opts.q && { OR: [{ title: { contains: opts.q, mode: "insensitive" } }, { slug: { contains: opts.q.toLowerCase() } }, { variants: { some: { sku: { contains: opts.q.toUpperCase() } } } }] }),
  };
  const [total, rows] = await Promise.all([
    db.product.count({ where }),
    db.product.findMany({
      where,
      orderBy: [{ updatedAt: "desc" }],
      skip: (opts.page - 1) * perPage,
      take: perPage,
      include: { category: { select: { name: true } }, variants: { select: { price: true, stock: true, lowStockThreshold: true } }, media: { orderBy: { position: "asc" }, take: 1, include: { media: true } } },
    }),
  ]);
  return { total, pages: Math.max(1, Math.ceil(total / perPage)), rows };
}

export async function getProductForEdit(id: string) {
  return db.product.findUnique({
    where: { id },
    include: {
      variants: { orderBy: [{ position: "asc" }, { sku: "asc" }], include: { _count: { select: { orderItems: true } } } },
      media: { orderBy: { position: "asc" }, include: { media: true } },
      collections: { select: { collectionId: true } },
    },
  });
}

export const catalogOptions = async () => {
  const [categories, collections] = await Promise.all([
    db.category.findMany({ orderBy: { position: "asc" }, select: { id: true, name: true, slug: true } }),
    db.collection.findMany({ orderBy: { position: "asc" }, select: { id: true, title: true, slug: true } }),
  ]);
  return { categories, collections };
};

const productData = (i: ProductInput) => {
  const { collectionIds: _c, ...rest } = i;
  return { ...rest, qcChecklist: i.qcChecklist as Prisma.InputJsonValue };
};

async function setCollections(tx: Prisma.TransactionClient, productId: string, ids: string[]) {
  const current = await tx.collectionProduct.findMany({ where: { productId } });
  const keep = new Set(ids);
  await tx.collectionProduct.deleteMany({ where: { productId, collectionId: { notIn: ids } } });
  const add = ids.filter((id) => !current.some((c) => c.collectionId === id));
  if (add.length) await tx.collectionProduct.createMany({ data: add.map((collectionId) => ({ productId, collectionId, position: 9999 })) });
  return [...keep];
}

function uniqueViolation(err: unknown, field: string, message: string): never {
  if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002" && String(err.meta?.target).includes(field)) throw new CatalogAdminError("duplicate", message, 409);
  throw err;
}

export async function createProduct(input: ProductInput, actor: Actor) {
  try {
    const p = await db.$transaction(async (tx) => {
      const product = await tx.product.create({ data: { ...productData(input), publishedAt: input.status === "active" ? new Date() : null } });
      await setCollections(tx, product.id, input.collectionIds);
      await audit({ actorId: actor.id, action: "product.created", entity: "product", entityId: product.id, diff: { slug: input.slug, title: input.title, status: input.status }, ip: actor.ip }, tx);
      return product;
    });
    await catalogChanged();
    return p;
  } catch (err) {
    uniqueViolation(err, "slug", "Another product already uses this URL slug.");
  }
}

export async function updateProduct(id: string, input: ProductInput, actor: Actor) {
  try {
    const p = await db.$transaction(async (tx) => {
      const before = await tx.product.findUniqueOrThrow({ where: { id }, include: { collections: true } });
      if (input.status === "active") await assertSellable(tx, id);
      const data = productData(input);
      const product = await tx.product.update({ where: { id }, data: { ...data, ...(input.status === "active" && !before.publishedAt && { publishedAt: new Date() }) } });
      await setCollections(tx, id, input.collectionIds);
      const diff = changes(before as unknown as Record<string, unknown>, data as Record<string, unknown>);
      const beforeCols = before.collections.map((c) => c.collectionId).sort();
      if (JSON.stringify(beforeCols) !== JSON.stringify([...input.collectionIds].sort())) diff.collections = { from: beforeCols, to: input.collectionIds };
      if (Object.keys(diff).length) await audit({ actorId: actor.id, action: "product.updated", entity: "product", entityId: id, diff: diff as Prisma.InputJsonValue, ip: actor.ip }, tx);
      return product;
    });
    await catalogChanged();
    return p;
  } catch (err) {
    uniqueViolation(err, "slug", "Another product already uses this URL slug.");
  }
}

/** An active product needs at least one variant and one image, so the shop never shows an empty page. */
async function assertSellable(tx: Prisma.TransactionClient, productId: string) {
  const [variants, media] = await Promise.all([tx.variant.count({ where: { productId } }), tx.productMedia.count({ where: { productId } })]);
  if (!variants || !media) throw new CatalogAdminError("not_ready", "Add at least one variant and one image before making the product active.", 422);
}

/**
 * Saves the variant table. Stock changes are written to the inventory ledger. Variants removed from the
 * table are deleted only when no order or bag refers to them; otherwise the save is refused.
 */
export async function saveVariants(productId: string, variants: VariantInput[], actor: Actor) {
  const skus = variants.map((v) => v.sku);
  const dup = skus.find((s, i) => skus.indexOf(s) !== i);
  if (dup) throw new CatalogAdminError("duplicate", `SKU ${dup} appears twice.`, 422);
  try {
    await db.$transaction(async (tx) => {
      const product = await tx.product.findUniqueOrThrow({ where: { id: productId } });
      const existing = await tx.variant.findMany({ where: { productId }, include: { _count: { select: { orderItems: true, cartItems: true } } } });
      const keepIds = new Set(variants.map((v) => v.id).filter(Boolean));
      const removed = existing.filter((v) => !keepIds.has(v.id));
      const blocked = removed.filter((v) => v._count.orderItems > 0);
      if (blocked.length) throw new CatalogAdminError("in_use", `Variant ${blocked[0]!.sku} has orders and cannot be removed. Set its stock to 0 instead.`);
      if (removed.length) {
        await tx.cartItem.deleteMany({ where: { variantId: { in: removed.map((v) => v.id) } } });
        await tx.variant.deleteMany({ where: { id: { in: removed.map((v) => v.id) } } });
      }
      const log: Record<string, unknown> = {};
      for (const [position, v] of variants.entries()) {
        const data = {
          sku: v.sku, size: v.size, color: v.color, colorHex: v.colorHex, price: new Prisma.Decimal(v.price),
          compareAtPrice: v.compareAtPrice ? new Prisma.Decimal(v.compareAtPrice) : null, cost: v.cost ? new Prisma.Decimal(v.cost) : null,
          stock: v.stock, lowStockThreshold: v.lowStockThreshold, weightGrams: v.weightGrams, barcode: v.barcode,
          measurements: v.measurements as Prisma.InputJsonValue, position,
        };
        const prev = v.id ? existing.find((e) => e.id === v.id) : undefined;
        if (v.id && !prev) throw new CatalogAdminError("not_found", "A variant was removed by someone else. Reload and try again.");
        if (prev) {
          const diff = changes(prev as unknown as Record<string, unknown>, data as Record<string, unknown>);
          delete diff.position;
          if (Object.keys(diff).length) log[v.sku] = diff;
          await tx.variant.update({ where: { id: prev.id }, data });
          if (prev.stock !== v.stock) await tx.inventoryMovement.create({ data: { variantId: prev.id, delta: v.stock - prev.stock, reason: "admin_adjustment" } });
        } else {
          const created = await tx.variant.create({ data: { ...data, productId, currency: "USD" } });
          log[v.sku] = "created";
          if (v.stock) await tx.inventoryMovement.create({ data: { variantId: created.id, delta: v.stock, reason: "admin_initial_stock" } });
        }
      }
      for (const r of removed) log[r.sku] = "removed";
      if (product.status === "active" && variants.length === 0) throw new CatalogAdminError("not_ready", "An active product needs at least one variant. Archive it instead.", 422);
      if (Object.keys(log).length) await audit({ actorId: actor.id, action: "product.variants_saved", entity: "product", entityId: productId, diff: log as Prisma.InputJsonValue, ip: actor.ip }, tx);
    });
  } catch (err) {
    uniqueViolation(err, "sku", "One of these SKUs is already used by another product.");
  }
  await catalogChanged();
}

/** SKU from product slug, colour and size: LE-CADTOT-NOI-OS (same scheme as the seed catalogue). */
export function skuFor(slug: string, color: string | null, size: string | null) {
  const base = slug.split("-").map((w) => w.slice(0, 3).toUpperCase()).join("");
  const col = (color ?? "STD").replace(/[^A-Za-z]/g, "").slice(0, 3).toUpperCase() || "STD";
  return ["LE", base, col, size ? size.replace(/[^A-Za-z0-9]/g, "").toUpperCase() : "OS"].join("-");
}

export const matrixSchema = z.object({
  sizes: z.array(z.string().trim().min(1).max(20)).max(30).default([]),
  colors: z.array(z.object({ name: z.string().trim().min(1).max(40), hex: z.string().regex(/^#[0-9a-fA-F]{6}$/).nullish() })).max(20).default([]),
  price: money,
  stock: z.coerce.number().int().min(0).max(100_000).default(0),
});

/** Creates the missing size × colour combinations; existing combinations are left untouched. */
export async function generateMatrix(productId: string, input: z.infer<typeof matrixSchema>, actor: Actor) {
  const product = await db.product.findUniqueOrThrow({ where: { id: productId }, include: { variants: true } });
  const sizes = input.sizes.length ? input.sizes : [null];
  const colors = input.colors.length ? input.colors : [{ name: null as string | null, hex: null as string | null | undefined }];
  const have = new Set(product.variants.map((v) => `${v.color ?? ""}|${v.size ?? ""}`));
  const toCreate: Prisma.VariantCreateManyInput[] = [];
  let position = product.variants.length;
  for (const c of colors) {
    for (const s of sizes) {
      if (have.has(`${c.name ?? ""}|${s ?? ""}`)) continue;
      toCreate.push({ productId, sku: skuFor(product.slug, c.name, s), color: c.name, colorHex: c.hex ?? null, size: s, price: new Prisma.Decimal(input.price), currency: "USD", stock: input.stock, measurements: {}, position: position++ });
    }
  }
  if (!toCreate.length) return { created: 0 };
  // Similar slugs can abbreviate to the same SKU: give a taken SKU the first free numeric suffix.
  const taken = new Set((await db.variant.findMany({ where: { OR: toCreate.map((v) => ({ sku: { startsWith: v.sku } })) }, select: { sku: true } })).map((v) => v.sku));
  for (const v of toCreate) {
    let sku = v.sku;
    for (let n = 2; taken.has(sku); n++) sku = `${v.sku}-${n}`;
    taken.add(sku);
    v.sku = sku;
  }
  try {
    await db.$transaction(async (tx) => {
      await tx.variant.createMany({ data: toCreate });
      if (input.stock) {
        const rows = await tx.variant.findMany({ where: { sku: { in: toCreate.map((v) => v.sku) } }, select: { id: true } });
        await tx.inventoryMovement.createMany({ data: rows.map((r) => ({ variantId: r.id, delta: input.stock, reason: "admin_initial_stock" })) });
      }
      await audit({ actorId: actor.id, action: "product.variants_generated", entity: "product", entityId: productId, diff: { skus: toCreate.map((v) => v.sku) }, ip: actor.ip }, tx);
    });
  } catch (err) {
    uniqueViolation(err, "sku", "A generated SKU is already used by another product. Edit the SKUs by hand.");
  }
  await catalogChanged();
  return { created: toCreate.length };
}
