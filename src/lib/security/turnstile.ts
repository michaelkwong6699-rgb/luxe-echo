import type { NextRequest } from "next/server";
import { fail, clientIp } from "@/lib/http/api";
import { logger } from "@/lib/logger";

/**
 * Cloudflare Turnstile (DESIGN.md §10) on the public forms that send email or create records: sign-up,
 * magic link, newsletter, restock alerts, the Client Care form and appointment booking. The browser sends
 * the widget's token in the X-Turnstile-Token header. Without TURNSTILE_SECRET_KEY the check is off
 * (local development and tests); `npm run preflight -- --live` fails if it is missing.
 */
export const TURNSTILE_HEADER = "x-turnstile-token";
const VERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";

export const turnstileEnabled = () => !!process.env.TURNSTILE_SECRET_KEY && !!process.env.TURNSTILE_SITE_KEY;

export async function verifyTurnstile(token: string | null, ip: string | null, fetchImpl: typeof fetch = fetch): Promise<boolean> {
  const secret = process.env.TURNSTILE_SECRET_KEY;
  if (!secret) return true;
  if (!token || token.length > 2048) return false;
  try {
    const body = new URLSearchParams({ secret, response: token });
    if (ip) body.set("remoteip", ip);
    const res = await fetchImpl(VERIFY_URL, { method: "POST", body, signal: AbortSignal.timeout(5000) });
    const json = (await res.json()) as { success?: boolean; "error-codes"?: string[] };
    if (!json.success) logger.info("turnstile.rejected", { codes: json["error-codes"] });
    return json.success === true;
  } catch (err) {
    // Cloudflare unreachable: let the request through rather than lock clients out; rate limits still apply.
    logger.warn("turnstile.unavailable", { err: String(err) });
    return true;
  }
}

/** Null when the request passes; otherwise the 403 answer to return. */
export async function requireHuman(req: NextRequest) {
  if (await verifyTurnstile(req.headers.get(TURNSTILE_HEADER), clientIp(req) ?? null)) return null;
  return fail(403, "bot_check_failed", "Please confirm you are not a robot and try again.");
}
