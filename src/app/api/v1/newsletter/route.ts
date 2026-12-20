import { NextResponse, type NextRequest } from "next/server";
import { newsletterSchema } from "@/modules/notify/schema";
import { requestNewsletterSubscription } from "@/modules/notify/service";
import { logger } from "@/lib/logger";
import { clientIp } from "@/lib/http/api";
import { rateLimit } from "@/lib/security/rate-limit";
import { requireHuman } from "@/lib/security/turnstile";

export async function POST(req: NextRequest) {
  const bot = await requireHuman(req);
  if (bot) return bot;
  const requestId = req.headers.get("x-request-id") ?? crypto.randomUUID();
  if (!(await rateLimit(`newsletter:${clientIp(req) ?? "unknown"}`, 5, 3600))) {
    return NextResponse.json({ error: { code: "rate_limited", message: "Too many requests. Please try again later." } }, { status: 429 });
  }
  const body = await req.json().catch(() => null);
  const parsed = newsletterSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: { code: "validation_failed", message: "Invalid input", fields: parsed.error.flatten().fieldErrors } },
      { status: 422 },
    );
  }
  const ip = clientIp(req);
  try {
    await requestNewsletterSubscription(parsed.data, { ip, requestId });
  } catch (err) {
    logger.error("newsletter.failed", { requestId, err: String(err) });
    return NextResponse.json({ error: { code: "internal", message: "Could not subscribe" } }, { status: 500 });
  }
  return NextResponse.json({ data: { status: "pending_confirmation" } }, { status: 202, headers: { "Cache-Control": "no-store" } });
}
