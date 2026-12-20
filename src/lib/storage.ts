import { createHash, createHmac } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

/**
 * Object storage for uploaded photographs (product media and QC photography).
 * - Cloudflare R2 when R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET and R2_PUBLIC_URL are
 *   set (S3 API, AWS Signature V4, no SDK).
 * - Otherwise the local disk under MEDIA_DIR (default .data/media), served by /api/media/files/… —
 *   for development and the compose stack only.
 */
export const MAX_UPLOAD_BYTES = 20 * 1024 * 1024;
export const KEY_RE = /^[a-z0-9][a-z0-9/_.-]{0,200}$/i;

export type ImageType = "image/jpeg" | "image/png" | "image/webp";
export type MediaType = ImageType | "video/mp4";
/** Upload whitelist (DESIGN.md §10): JPEG, PNG, WebP and MP4, at most 20 MB, checked by content. */
export const EXT: Record<MediaType, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "video/mp4": "mp4" };

const MP4_BRANDS = new Set(["isom", "iso2", "iso4", "iso5", "iso6", "mp41", "mp42", "avc1", "dash", "M4V "]);

/** Detects an MP4 by its ftyp box and reads the first video track's size from a tkhd box when present. */
export function inspectVideo(buf: Buffer): { type: "video/mp4"; width: number; height: number } | null {
  if (buf.length < 16 || buf.toString("ascii", 4, 8) !== "ftyp" || !MP4_BRANDS.has(buf.toString("ascii", 8, 12))) return null;
  let at = buf.indexOf("tkhd");
  while (at > 3) {
    const size = buf.readUInt32BE(at - 4);
    const start = at - 4;
    if (size >= 92 && start + size <= buf.length) {
      const width = buf.readUInt32BE(start + size - 8) >>> 16;
      const height = buf.readUInt32BE(start + size - 4) >>> 16;
      if (width && height) return { type: "video/mp4", width, height };
    }
    at = buf.indexOf("tkhd", at + 4);
  }
  return { type: "video/mp4", width: 1080, height: 1350 };
}

/** Detects the real type from the bytes (the browser's claim is not trusted) and reads the pixel size. */
export function inspectImage(buf: Buffer): { type: ImageType; width: number; height: number } | null {
  if (buf.length > 24 && buf.readUInt32BE(0) === 0x89504e47) return { type: "image/png", width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
  if (buf.length > 30 && buf.toString("ascii", 0, 4) === "RIFF" && buf.toString("ascii", 8, 12) === "WEBP") {
    const chunk = buf.toString("ascii", 12, 16);
    if (chunk === "VP8X") return { type: "image/webp", width: 1 + buf.readUIntLE(24, 3), height: 1 + buf.readUIntLE(27, 3) };
    if (chunk === "VP8L") {
      const b = buf.readUInt32LE(21);
      return { type: "image/webp", width: (b & 0x3fff) + 1, height: ((b >> 14) & 0x3fff) + 1 };
    }
    if (chunk === "VP8 ") return { type: "image/webp", width: buf.readUInt16LE(26) & 0x3fff, height: buf.readUInt16LE(28) & 0x3fff };
    return null;
  }
  if (buf.length > 4 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    let i = 2;
    while (i + 9 < buf.length) {
      if (buf[i] !== 0xff) { i++; continue; }
      const marker = buf[i + 1]!;
      const len = buf.readUInt16BE(i + 2);
      // SOF0–SOF15 except DHT (C4), JPG (C8) and DAC (CC) carry the frame size.
      if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
        return { type: "image/jpeg", height: buf.readUInt16BE(i + 5), width: buf.readUInt16BE(i + 7) };
      }
      i += 2 + len;
    }
    return null;
  }
  return null;
}

const r2 = () => {
  const { R2_ACCOUNT_ID: account, R2_ACCESS_KEY_ID: keyId, R2_SECRET_ACCESS_KEY: secret, R2_BUCKET: bucket, R2_PUBLIC_URL: publicUrl } = process.env;
  return account && keyId && secret && bucket && publicUrl ? { account, keyId, secret, bucket, publicUrl: publicUrl.replace(/\/$/, "") } : null;
};

export const mediaDir = () => path.resolve(process.env.MEDIA_DIR ?? ".data/media");

const hex = (b: Buffer | string) => createHash("sha256").update(b).digest("hex");
const hmac = (k: Buffer | string, s: string) => createHmac("sha256", k).update(s).digest();

/** AWS Signature V4 headers for a PUT to R2 (region "auto", service "s3"). */
export function signR2Put(opts: { account: string; keyId: string; secret: string; bucket: string; key: string; body: Buffer; contentType: string; now?: Date }) {
  const host = `${opts.account}.r2.cloudflarestorage.com`;
  const amzDate = (opts.now ?? new Date()).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const day = amzDate.slice(0, 8);
  const payloadHash = hex(opts.body);
  const canonicalUri = `/${opts.bucket}/${opts.key.split("/").map(encodeURIComponent).join("/")}`;
  const headers: Record<string, string> = { "content-type": opts.contentType, host, "x-amz-content-sha256": payloadHash, "x-amz-date": amzDate };
  const signed = Object.keys(headers).sort();
  const canonical = ["PUT", canonicalUri, "", ...signed.map((h) => `${h}:${headers[h]}`), "", signed.join(";"), payloadHash].join("\n");
  const scope = `${day}/auto/s3/aws4_request`;
  const toSign = ["AWS4-HMAC-SHA256", amzDate, scope, hex(canonical)].join("\n");
  const kSigning = hmac(hmac(hmac(hmac(`AWS4${opts.secret}`, day), "auto"), "s3"), "aws4_request");
  const signature = createHmac("sha256", kSigning).update(toSign).digest("hex");
  return {
    url: `https://${host}${canonicalUri}`,
    headers: {
      "Content-Type": opts.contentType,
      "x-amz-content-sha256": payloadHash,
      "x-amz-date": amzDate,
      Authorization: `AWS4-HMAC-SHA256 Credential=${opts.keyId}/${scope}, SignedHeaders=${signed.join(";")}, Signature=${signature}`,
    },
  };
}

export async function putObject(key: string, body: Buffer, contentType: string): Promise<{ url: string }> {
  if (!KEY_RE.test(key) || key.includes("..")) throw new Error(`Invalid storage key: ${key}`);
  const cfg = r2();
  if (cfg) {
    const req = signR2Put({ ...cfg, key, body, contentType });
    const res = await fetch(req.url, { method: "PUT", headers: req.headers, body: new Uint8Array(body), signal: AbortSignal.timeout(30_000) });
    if (!res.ok) throw new Error(`R2 upload failed (${res.status})`);
    return { url: `${cfg.publicUrl}/${key}` };
  }
  const file = path.join(mediaDir(), key);
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, body);
  return { url: `/api/media/files/${key}` };
}

export async function readLocalObject(key: string): Promise<Buffer | null> {
  if (!KEY_RE.test(key) || key.includes("..")) return null;
  const file = path.join(mediaDir(), key);
  if (!file.startsWith(mediaDir() + path.sep)) return null;
  return readFile(file).catch(() => null);
}
