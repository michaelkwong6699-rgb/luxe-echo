import { createHmac, timingSafeEqual } from "node:crypto";

/** Replay window for signed webhooks (DESIGN.md §7.3.5). */
export const WEBHOOK_TOLERANCE_SECONDS = 300;

export function hmacHex(secret: string, payload: string) {
  return createHmac("sha256", secret).update(payload, "utf8").digest("hex");
}

function safeEqualHex(a: string, b: string) {
  const ab = Buffer.from(a, "hex");
  const bb = Buffer.from(b, "hex");
  return ab.length === bb.length && ab.length > 0 && timingSafeEqual(ab, bb);
}

/**
 * Verifies a `t=<unix>,v1=<hex>[,v1=<hex>]` signature header over `${t}.${body}`
 * (the scheme Stripe uses; the local test provider uses the same).
 */
export function verifyTimestampedSignature(header: string | null, body: string, secret: string, nowSeconds = Math.floor(Date.now() / 1000)) {
  if (!header || !secret) return false;
  const parts = header.split(",").map((p) => p.trim().split("=") as [string, string]);
  const t = Number(parts.find(([k]) => k === "t")?.[1]);
  const sigs = parts.filter(([k]) => k === "v1").map(([, v]) => v);
  if (!Number.isFinite(t) || sigs.length === 0) return false;
  if (Math.abs(nowSeconds - t) > WEBHOOK_TOLERANCE_SECONDS) return false;
  const expected = hmacHex(secret, `${t}.${body}`);
  return sigs.some((s) => safeEqualHex(s, expected));
}

export function signTimestamped(body: string, secret: string, nowSeconds = Math.floor(Date.now() / 1000)) {
  return `t=${nowSeconds},v1=${hmacHex(secret, `${nowSeconds}.${body}`)}`;
}
