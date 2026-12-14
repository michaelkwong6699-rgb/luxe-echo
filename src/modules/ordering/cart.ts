import { randomBytes } from "node:crypto";
import { db } from "@/lib/db";
import { fromMinor, toMinor } from "@/lib/currency";
import { discountMinor } from "./pricing";
import { EMPTY_CART, type CartDTO } from "./types";
import { MAX_QTY_PER_LINE } from "./schema";

export const CART_COOKIE = "LE_CART";
export const CART_TTL_DAYS = 30;

export class CartError extends Error {
  constructor(
    public code: "not_found" | "out_of_stock" | "invalid_code" | "limit",
    message: string,
    public status = 409,
  ) {
    super(message);
  }
}

const cartInclude = {
  items: {
    orderBy: { createdAt: "asc" as const },
    include: {
      variant: {
        include: {
          product: {
            select: {
              slug: true,
              title: true,
              status: true,
              media: { where: { role: { in: ["primary", "colour"] } }, include: { media: true }, orderBy: { position: "asc" as const } },
            },
          },
        },
      },
    },
  },
};

type CartRow = NonNullable<Awaited<ReturnType<typeof findCart>>>;

function findCart(token: string) {
  return db.cart.findUnique({ where: { token }, include: cartInclude });
}

async function findDiscount(code: string | null) {
  if (!code) return null;
  const d = await db.discount.findUnique({ where: { code } });
  const now = new Date();
  if (!d || !d.active) return null;
  if (d.startsAt && d.startsAt > now) return null;
  if (d.endsAt && d.endsAt < now) return null;
  if (d.maxUses !== null && d.usedCount >= d.maxUses) return null;
  return d;
}

export async function toDTO(cart: CartRow | null): Promise<CartDTO> {
  if (!cart) return EMPTY_CART;
  const items = cart.items
    .filter((i) => i.variant.product.status === "active")
    .map((i) => {
      const unit = toMinor(i.variant.price.toString());
      const media = i.variant.product.media.find((m) => m.color === i.variant.color) ?? i.variant.product.media[0];
      return {
        id: i.id,
        variantId: i.variantId,
        sku: i.variant.sku,
        slug: i.variant.product.slug,
        title: i.variant.product.title,
        color: i.variant.color,
        size: i.variant.size,
        quantity: i.quantity,
        unitPrice: fromMinor(unit),
        lineTotal: fromMinor(unit * BigInt(i.quantity)),
        stock: i.variant.stock,
        image: media ? { url: media.media.url, alt: i.variant.product.title } : null,
      };
    });
  const subtotal = items.reduce((s, i) => s + toMinor(i.lineTotal), 0n);
  const discount = await findDiscount(cart.discountCode);
  const off = discountMinor(subtotal, discount && { type: discount.type, value: discount.value.toString(), minSubtotal: discount.minSubtotal?.toString() ?? null }, toMinor);
  return {
    id: cart.id,
    currency: cart.currency,
    items,
    itemCount: items.reduce((n, i) => n + i.quantity, 0),
    giftWrap: cart.giftWrap,
    giftMessage: cart.giftMessage,
    discountCode: discount ? cart.discountCode : null,
    subtotal: fromMinor(subtotal),
    discountTotal: fromMinor(off),
    shippingTotal: "0.00",
    total: fromMinor(subtotal - off),
  };
}

export async function getCart(token: string | undefined): Promise<CartDTO> {
  return toDTO(token ? await findCart(token) : null);
}

async function ensureCart(token: string | undefined): Promise<{ token: string; id: string }> {
  if (token) {
    const existing = await db.cart.findUnique({ where: { token }, select: { id: true } });
    if (existing) return { token, id: existing.id };
  }
  const newToken = randomBytes(24).toString("base64url");
  const expiresAt = new Date(Date.now() + CART_TTL_DAYS * 86_400_000);
  const cart = await db.cart.create({ data: { token: newToken, expiresAt } });
  return { token: newToken, id: cart.id };
}

async function audit(action: string, cartId: string, diff: object, ip?: string) {
  await db.auditLog.create({ data: { action, entity: "cart", entityId: cartId, diff, ip } });
}

export async function addItem(token: string | undefined, variantId: string, quantity: number, ip?: string) {
  const variant = await db.variant.findUnique({ where: { id: variantId }, include: { product: { select: { status: true } } } });
  if (!variant || variant.product.status !== "active") throw new CartError("not_found", "This piece is no longer available.", 404);
  const cart = await ensureCart(token);
  const existing = await db.cartItem.findUnique({ where: { cartId_variantId: { cartId: cart.id, variantId } } });
  const next = (existing?.quantity ?? 0) + quantity;
  if (next > MAX_QTY_PER_LINE) throw new CartError("limit", `A maximum of ${MAX_QTY_PER_LINE} per piece.`);
  if (next > variant.stock) throw new CartError("out_of_stock", "Not enough pieces remain in this run.");
  await db.cartItem.upsert({
    where: { cartId_variantId: { cartId: cart.id, variantId } },
    create: { cartId: cart.id, variantId, quantity },
    update: { quantity: next },
  });
  await audit("cart.item_added", cart.id, { variantId, quantity }, ip);
  return { token: cart.token, cart: await getCart(cart.token) };
}

async function ownedItem(token: string | undefined, itemId: string) {
  if (!token) throw new CartError("not_found", "Bag not found.", 404);
  const item = await db.cartItem.findFirst({ where: { id: itemId, cart: { token } }, include: { variant: true } });
  if (!item) throw new CartError("not_found", "Item not found.", 404);
  return item;
}

export async function updateItem(token: string | undefined, itemId: string, quantity: number, ip?: string) {
  const item = await ownedItem(token, itemId);
  if (quantity === 0) {
    await db.cartItem.delete({ where: { id: item.id } });
  } else {
    if (quantity > item.variant.stock) throw new CartError("out_of_stock", "Not enough pieces remain in this run.");
    await db.cartItem.update({ where: { id: item.id }, data: { quantity } });
  }
  await audit("cart.item_updated", item.cartId, { itemId, quantity }, ip);
  return getCart(token);
}

export async function removeItem(token: string | undefined, itemId: string, ip?: string) {
  return updateItem(token, itemId, 0, ip);
}

export async function updateCart(
  token: string | undefined,
  patch: { giftWrap?: boolean; giftMessage?: string | null; discountCode?: string | null },
  ip?: string,
) {
  const cart = await ensureCart(token);
  if (patch.discountCode) {
    const d = await findDiscount(patch.discountCode);
    if (!d) throw new CartError("invalid_code", "This code isn't valid.", 422);
  }
  await db.cart.update({
    where: { id: cart.id },
    data: {
      ...(patch.giftWrap !== undefined && { giftWrap: patch.giftWrap }),
      ...(patch.giftMessage !== undefined && { giftMessage: patch.giftMessage || null }),
      ...(patch.discountCode !== undefined && { discountCode: patch.discountCode }),
    },
  });
  await audit("cart.updated", cart.id, patch, ip);
  return { token: cart.token, cart: await getCart(cart.token) };
}
