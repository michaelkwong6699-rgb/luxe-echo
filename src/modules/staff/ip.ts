import { isIP } from "node:net";

/**
 * Admin IP allowlist matching. Entries are single addresses (IPv4 or IPv6) or IPv4 CIDR ranges.
 * An empty list allows every address.
 */
export function validAllowlistEntry(entry: string): boolean {
  const [addr, bits, extra] = entry.trim().split("/");
  if (extra !== undefined || !addr) return false;
  if (bits === undefined) return isIP(addr) !== 0;
  return isIP(addr) === 4 && /^\d{1,2}$/.test(bits) && Number(bits) <= 32;
}

const v4 = (ip: string) => ip.split(".").reduce((n, o) => (n << 8) + Number(o), 0) >>> 0;

function matches(ip: string, entry: string): boolean {
  const [addr, bits] = entry.trim().split("/");
  const plain = ip.replace(/^::ffff:/, "");
  if (bits === undefined) return addr === ip || addr === plain;
  if (isIP(plain) !== 4) return false;
  const mask = Number(bits) === 0 ? 0 : (0xffffffff << (32 - Number(bits))) >>> 0;
  return (v4(plain) & mask) === (v4(addr!) & mask);
}

export function ipAllowed(ip: string | null | undefined, allowlist: readonly string[]): boolean {
  if (!allowlist.length) return true;
  if (!ip) return false;
  return allowlist.some((e) => matches(ip, e));
}

/**
 * The client's address. Behind a proxy set CLIENT_IP_HEADER to the header it writes and clients cannot
 * forge (e.g. fly-client-ip or cf-connecting-ip). Otherwise the first X-Forwarded-For entry is used,
 * which is fine locally but must not be relied on for the allowlist in production.
 */
export function clientIpFrom(headers: Headers): string | null {
  const trusted = process.env.CLIENT_IP_HEADER?.trim().toLowerCase();
  if (trusted) return headers.get(trusted)?.trim() || null;
  return headers.get("x-forwarded-for")?.split(",")[0]?.trim() || headers.get("x-real-ip") || null;
}
