import { NextResponse, type NextRequest } from "next/server";
import { newsletterSchema } from "@/modules/notify/schema";
import { requestNewsletterSubscription } from "@/modules/notify/service";
import { logger } from "@/lib/logger";

export async function POST(req: NextRequest) {
  const requestId = req.headers.get("x-request-id") ?? crypto.randomUUID();
  const body = await req.json().catch(() => null);
  const parsed = newsletterSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: { code: "validation_failed", message: "Invalid input", fields: parsed.error.flatten().fieldErrors } },
      { status: 422 },
    );
  }
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  try {
    await requestNewsletterSubscription(parsed.data, { ip, requestId });
  } catch (err) {
    logger.error("newsletter.failed", { requestId, err: String(err) });
    return NextResponse.json({ error: { code: "internal", message: "Could not subscribe" } }, { status: 500 });
  }
  return NextResponse.json({ data: { status: "pending_confirmation" } }, { status: 202, headers: { "Cache-Control": "no-store" } });
}
