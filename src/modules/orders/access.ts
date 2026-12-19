import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Guest order links carry an HMAC of the order number, so an order page cannot be read by guessing numbers.
 * Uses APP_SECRET.
 */
function secret() {
  const s = process.env.APP_SECRET;
  if (!s && process.env.NODE_ENV === "production") throw new Error("APP_SECRET is not set");
  return s ?? "dev-only-order-access-secret";
}

export const signOrderAccess = (number: string) => createHmac("sha256", secret()).update(`order:${number}`).digest("base64url").slice(0, 32);

export function verifyOrderAccess(number: string, key: string | null | undefined) {
  if (!key) return false;
  const a = Buffer.from(signOrderAccess(number));
  const b = Buffer.from(key);
  return a.length === b.length && timingSafeEqual(a, b);
}
