import { z } from "zod";

const email = z.email().max(254).transform((e) => e.toLowerCase().trim());
const password = z.string().min(10, "Use at least 10 characters.").max(200);

export const registerSchema = z.object({ email, password, firstName: z.string().trim().min(1).max(80), lastName: z.string().trim().min(1).max(80), acceptsMarketing: z.boolean().default(false) });
export const loginSchema = z.object({ email, password: z.string().min(1).max(200) });
export const magicLinkSchema = z.object({ email, next: z.string().startsWith("/").max(300).optional() });
export const addressSchema = z.object({
  firstName: z.string().trim().min(1).max(80),
  lastName: z.string().trim().min(1).max(80),
  company: z.string().trim().max(120).optional().or(z.literal("")),
  line1: z.string().trim().min(1).max(200),
  line2: z.string().trim().max(200).optional().or(z.literal("")),
  city: z.string().trim().min(1).max(120),
  region: z.string().trim().max(120).optional().or(z.literal("")),
  postalCode: z.string().trim().min(1).max(20),
  country: z.string().length(2).toUpperCase(),
  phone: z.string().trim().max(40).optional().or(z.literal("")),
});
export type AddressInput = z.infer<typeof addressSchema>;
