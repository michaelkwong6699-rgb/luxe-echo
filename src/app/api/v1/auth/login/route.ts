import type { NextRequest } from "next/server";
import { ok, fail, parseJson, clientIp, handleError } from "@/lib/http/api";
import { rateLimit } from "@/lib/security/rate-limit";
import { loginSchema } from "@/modules/auth/schema";
import { AuthError, login } from "@/modules/auth/service";
import { createSession, writeSessionCookie } from "@/modules/auth/session";

export async function POST(req: NextRequest) {
  const ip = clientIp(req);
  const parsed = await parseJson(req, loginSchema);
  if ("error" in parsed) return parsed.error;
  if (!(await rateLimit(`login:${ip ?? "unknown"}`, 20, 900)) || !(await rateLimit(`login-email:${parsed.data.email}`, 8, 900))) {
    return fail(429, "rate_limited", "Too many attempts. Please wait 15 minutes or use a sign-in link.");
  }
  try {
    const customer = await login(parsed.data.email, parsed.data.password, ip);
    const token = await createSession(customer.id, { ip, userAgent: req.headers.get("user-agent") });
    return writeSessionCookie(ok({ email: customer.email }), token);
  } catch (err) {
    if (err instanceof AuthError) return fail(err.status, err.code, err.message);
    return handleError(err, "auth.login");
  }
}
