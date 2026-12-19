import { z } from "zod";
import { SUPPORTED_CURRENCIES } from "@/lib/currency";
import { routing } from "@/lib/i18n/routing";
import { addressSchema } from "../auth/schema";
import { isShippingCountry, PROVIDER_IDS } from "./regions";

const shippingAddress = addressSchema.refine((a) => isShippingCountry(a.country), { message: "We don't deliver to this country yet.", path: ["country"] });

export const quoteSchema = z.object({ country: z.string().length(2).toUpperCase(), currency: z.enum(SUPPORTED_CURRENCIES) });

export const paymentOptionsSchema = quoteSchema;

export const checkoutSchema = z
  .object({
    email: z.email().max(254).transform((e) => e.toLowerCase().trim()),
    shipping: shippingAddress,
    billingSameAsShipping: z.boolean().default(true),
    billing: addressSchema.optional(),
    currency: z.enum(SUPPORTED_CURRENCIES),
    locale: z.enum(routing.locales).default("en"),
    acceptsMarketing: z.boolean().default(false),
    acceptsTerms: z.literal(true, { error: "Please accept the terms of sale." }),
    /** The payment option the client chose; omitted by API clients, which get the region's first provider. */
    paymentProvider: z.enum(PROVIDER_IDS).optional(),
  })
  .refine((v) => v.billingSameAsShipping || !!v.billing, { message: "Billing address is required.", path: ["billing"] });

export type CheckoutInput = z.infer<typeof checkoutSchema>;
