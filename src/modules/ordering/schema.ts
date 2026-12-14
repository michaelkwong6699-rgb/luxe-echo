import { z } from "zod";

export const MAX_QTY_PER_LINE = 5;

export const addItemSchema = z.object({
  variantId: z.uuid(),
  quantity: z.number().int().min(1).max(MAX_QTY_PER_LINE).default(1),
});

export const updateItemSchema = z.object({
  quantity: z.number().int().min(0).max(MAX_QTY_PER_LINE),
});

export const updateCartSchema = z
  .object({
    giftWrap: z.boolean().optional(),
    giftMessage: z.string().trim().max(200).nullable().optional(),
    discountCode: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z0-9-]{3,32}$/)
      .nullable()
      .optional(),
  })
  .strict();
