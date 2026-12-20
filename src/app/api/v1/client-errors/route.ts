import type { NextRequest } from "next/server";
import { z } from "zod";
import { clientIp } from "@/lib/http/api";
import { rateLimit } from "@/lib/security/rate-limit";
import { logger } from "@/lib/logger";
import { reportError } from "@/lib/observability/sentry";

const schema = z.object({
  message: z.string().max(500),
  name: z.string().max(100).optional(),
  stack: z.string().max(8000).optional(),
  url: z.string().max(500).optional(),
  digest: z.string().max(100).optional(),
});

/** POST /api/v1/client-errors — browser errors, forwarded to Sentry. Always 204 so nothing retries. */
export async function POST(req: NextRequest) {
  const ip = clientIp(req);
  if (!(await rateLimit(`client-errors:${ip ?? "unknown"}`, 30, 3600))) return new Response(null, { status: 204 });
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return new Response(null, { status: 204 });
  const { message, name, stack, url, digest } = parsed.data;
  const requestId = req.headers.get("x-request-id") ?? undefined;
  logger.warn("client.error", { message, url, digest, requestId });
  await reportError({ message, platform: "javascript", stack: stack ? `${name ?? "Error"}: ${message}\n${stack.split("\n").slice(1).join("\n")}` : undefined, url, tags: { requestId, digest, side: "browser" }, extra: { userAgent: req.headers.get("user-agent")?.slice(0, 300) } });
  return new Response(null, { status: 204 });
}
