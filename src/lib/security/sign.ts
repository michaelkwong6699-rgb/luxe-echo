import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Purpose-bound HMAC signatures over APP_SECRET, for links in emails (unsubscribe, tracked clicks,
 * appointment and ticket links). A signature made for one purpose never verifies for another.
 */
function secret() {
  const s = process.env.APP_SECRET;
  if (!s && process.env.NODE_ENV === "production") throw new Error("APP_SECRET is not set");
  return s ?? "dev-only-link-secret";
}

export const sign = (purpose: string, value: string, length = 32) => createHmac("sha256", secret()).update(`${purpose}:${value}`).digest("base64url").slice(0, length);

export function verify(purpose: string, value: string, sig: string | null | undefined, length = 32) {
  if (!sig) return false;
  const a = Buffer.from(sign(purpose, value, length));
  const b = Buffer.from(sig);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Unsubscribe token: the email address and its signature, so the link works without a database lookup. */
export const unsubscribeToken = (email: string) => `${Buffer.from(email.toLowerCase()).toString("base64url")}.${sign("unsubscribe", email.toLowerCase(), 24)}`;

export function readUnsubscribeToken(token: string | null | undefined): string | null {
  const [b64, sig] = (token ?? "").split(".");
  if (!b64 || !sig) return null;
  let email: string;
  try {
    email = Buffer.from(b64, "base64url").toString("utf8");
  } catch {
    return null;
  }
  return verify("unsubscribe", email, sig, 24) ? email : null;
}
