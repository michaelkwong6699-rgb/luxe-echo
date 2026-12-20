import type { NextRequest } from "next/server";
import { ok, fail, parseJson, clientIp, handleError } from "@/lib/http/api";
import { rateLimit } from "@/lib/security/rate-limit";
import { registerSchema } from "@/modules/auth/schema";
import { AuthError, register } from "@/modules/auth/service";
import { createSession, writeSessionCookie } from "@/modules/auth/session";
import { readSource } from "@/lib/http/source";
import { requireHuman } from "@/lib/security/turnstile";

export async function POST(req: NextRequest) {
  const bot = await requireHuman(req);
  if (bot) return bot;
  const ip = clientIp(req);
  if (!(await rateLimit(`register:${ip ?? "unknown"}`, 5, 3600))) return fail(429, "rate_limited", "Too many attempts. Please try again later.");
  const parsed = await parseJson(req, registerSchema);
  if ("error" in parsed) return parsed.error;
  try {
    const customer = await register(parsed.data, ip, readSource(req));
    const token = await createSession(customer.id, { ip, userAgent: req.headers.get("user-agent") });
    return writeSessionCookie(ok({ email: customer.email }, { status: 201 }), token);
  } catch (err) {
    if (err instanceof AuthError) return fail(err.status, err.code, err.message);
    return handleError(err, "auth.register");
  }
}
