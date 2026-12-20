import type { NextRequest } from "next/server";
import { z } from "zod";
import { ok, fail, parseJson, clientIp, handleError } from "@/lib/http/api";
import { rateLimit } from "@/lib/security/rate-limit";
import { routing } from "@/lib/i18n/routing";
import { magicLinkSchema } from "@/modules/auth/schema";
import { sendMagicLink } from "@/modules/auth/service";
import { requireHuman } from "@/lib/security/turnstile";

const schema = magicLinkSchema.extend({ locale: z.enum(routing.locales).default("en") });

/** Always answers 202 so the response does not reveal whether an account exists. */
export async function POST(req: NextRequest) {
  const bot = await requireHuman(req);
  if (bot) return bot;
  const parsed = await parseJson(req, schema);
  if ("error" in parsed) return parsed.error;
  const ip = clientIp(req);
  if (!(await rateLimit(`magic:${ip ?? "unknown"}`, 10, 900)) || !(await rateLimit(`magic-email:${parsed.data.email}`, 3, 900))) {
    return fail(429, "rate_limited", "A link was sent recently. Please check your inbox.");
  }
  try {
    await sendMagicLink(parsed.data.email, parsed.data.locale, parsed.data.next);
    return ok({ sent: true }, { status: 202 });
  } catch (err) {
    return handleError(err, "auth.magic_link");
  }
}
