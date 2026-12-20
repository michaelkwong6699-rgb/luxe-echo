import { randomUUID } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { db } from "@/lib/db";
import { EXT, MAX_UPLOAD_BYTES, inspectImage, inspectVideo, putObject } from "@/lib/storage";
import { audit } from "../staff/audit";
import { CatalogAdminError, catalogChanged, type Actor } from "./admin";

/** Checks an uploaded file: JPEG, PNG or WebP by its bytes, at most 20 MB (DESIGN.md §10). */
export async function readImageUpload(file: File) {
  if (file.size > MAX_UPLOAD_BYTES) throw new CatalogAdminError("too_large", `${file.name} is larger than 20 MB.`, 413);
  const buf = Buffer.from(await file.arrayBuffer());
  const info = inspectImage(buf);
  if (!info || !info.width || !info.height) throw new CatalogAdminError("unsupported", `${file.name} is not a JPEG, PNG or WebP image.`, 415);
  return { buf, ...info };
}

/** Product media may also be a short MP4 film (DESIGN.md §10 upload whitelist). */
export async function readMediaUpload(file: File) {
  if (file.size > MAX_UPLOAD_BYTES) throw new CatalogAdminError("too_large", `${file.name} is larger than 20 MB.`, 413);
  const buf = Buffer.from(await file.arrayBuffer());
  const info = inspectImage(buf) ?? inspectVideo(buf);
  if (!info || !info.width || !info.height) throw new CatalogAdminError("unsupported", `${file.name} is not a JPEG, PNG, WebP image or an MP4 film.`, 415);
  return { buf, ...info };
}

/** Stores an image (or, for product media, an MP4 film) and records it as a media asset. */
export async function storeImage(prefix: string, file: File, alt: string, opts: { allowVideo?: boolean } = {}) {
  const img = opts.allowVideo ? await readMediaUpload(file) : await readImageUpload(file);
  const key = `${prefix}/${randomUUID()}.${EXT[img.type]}`;
  const { url } = await putObject(key, img.buf, img.type);
  return db.mediaAsset.create({ data: { key, url, width: img.width, height: img.height, alt: { en: alt }, mimeType: img.type, sizeBytes: img.buf.length } });
}

export async function addProductMedia(productId: string, files: File[], actor: Actor) {
  const product = await db.product.findUniqueOrThrow({ where: { id: productId }, include: { media: true } });
  const added: string[] = [];
  let position = product.media.length;
  for (const f of files) {
    const asset = await storeImage(`products/${product.slug}`, f, product.title, { allowVideo: true });
    await db.productMedia.create({ data: { productId, mediaId: asset.id, role: position === 0 ? "primary" : "gallery", position: position++ } });
    added.push(asset.key);
  }
  await audit({ actorId: actor.id, action: "product.media_added", entity: "product", entityId: productId, diff: { keys: added }, ip: actor.ip });
  await catalogChanged();
  return added.length;
}

export const mediaUpdateSchema = z.object({
  order: z.array(z.uuid()).max(100),
  items: z.array(z.object({ id: z.uuid(), alt: z.string().trim().min(1, "Alt text is required for accessibility.").max(200), role: z.enum(["primary", "secondary", "colour", "detail", "gallery"]), color: z.string().trim().max(40).nullish() })).max(100),
});

/** Saves order (drag and drop), alt text, role and colour. The first image is always the primary one. */
export async function updateProductMedia(productId: string, input: z.infer<typeof mediaUpdateSchema>, actor: Actor) {
  await db.$transaction(async (tx) => {
    const rows = await tx.productMedia.findMany({ where: { productId }, include: { media: true } });
    const ids = new Set(rows.map((r) => r.id));
    if (input.order.length !== rows.length || input.order.some((id) => !ids.has(id))) throw new CatalogAdminError("stale", "The images changed meanwhile. Reload and try again.");
    for (const [position, id] of input.order.entries()) {
      const item = input.items.find((i) => i.id === id);
      const row = rows.find((r) => r.id === id)!;
      const role = position === 0 ? "primary" : item?.role === "primary" ? "gallery" : (item?.role ?? row.role);
      await tx.productMedia.update({ where: { id }, data: { position, role, color: item?.color ?? row.color } });
      if (item && (row.media.alt as { en?: string } | null)?.en !== item.alt) {
        await tx.mediaAsset.update({ where: { id: row.mediaId }, data: { alt: { ...((row.media.alt as Prisma.JsonObject | null) ?? {}), en: item.alt } } });
      }
    }
    await audit({ actorId: actor.id, action: "product.media_updated", entity: "product", entityId: productId, diff: { order: input.order }, ip: actor.ip }, tx);
  });
  await catalogChanged();
}

export async function removeProductMedia(productId: string, productMediaId: string, actor: Actor) {
  await db.$transaction(async (tx) => {
    const row = await tx.productMedia.findFirst({ where: { id: productMediaId, productId }, include: { media: true, product: true } });
    if (!row) throw new CatalogAdminError("not_found", "Image not found.", 404);
    const count = await tx.productMedia.count({ where: { productId } });
    if (row.product.status === "active" && count <= 1) throw new CatalogAdminError("not_ready", "An active product needs at least one image.", 422);
    await tx.productMedia.delete({ where: { id: row.id } });
    const rest = await tx.productMedia.findMany({ where: { productId }, orderBy: { position: "asc" } });
    for (const [position, r] of rest.entries()) await tx.productMedia.update({ where: { id: r.id }, data: { position, ...(position === 0 && { role: "primary" }) } });
    await audit({ actorId: actor.id, action: "product.media_removed", entity: "product", entityId: productId, diff: { key: row.media.key }, ip: actor.ip }, tx);
  });
  await catalogChanged();
}
