import { z } from "zod";
import { routing } from "@/lib/i18n/routing";

export const newsletterSchema = z.object({
  email: z.email().max(254).transform((e) => e.toLowerCase().trim()),
  locale: z.enum(routing.locales).default("en"),
});
export type NewsletterInput = z.infer<typeof newsletterSchema>;
