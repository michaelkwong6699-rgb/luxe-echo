// Shared helpers for the backup and restore-drill scripts. Plain Node (no dependencies), so they run in the
// small backup image (Postgres client tools + Node), see Dockerfile.backup and docs/operations.md.
import { createHash, createHmac } from "node:crypto";
import { spawn } from "node:child_process";

export const env = (k, d) => (process.env[k] ?? "").trim() || d;

export function log(msg, fields = {}) {
  console.log(JSON.stringify({ ts: new Date().toISOString(), level: "info", msg, ...fields }));
}
export function fail(msg, fields = {}) {
  console.error(JSON.stringify({ ts: new Date().toISOString(), level: "error", msg, ...fields }));
}

/** Runs a command; resolves with stdout, rejects with stderr. Arguments are never passed through a shell. */
export function run(cmd, args, opts = {}) {
  return new Promise((resolve, reject) => {
    const p = spawn(cmd, args, { stdio: ["ignore", "pipe", "pipe"], ...opts });
    let out = "";
    let err = "";
    p.stdout.on("data", (d) => (out += d));
    p.stderr.on("data", (d) => (err += d));
    p.on("error", reject);
    p.on("close", (code) => (code === 0 ? resolve(out) : reject(new Error(`${cmd} exited ${code}: ${err.trim().slice(0, 2000)}`))));
  });
}

/** Tables whose row counts go into each backup's manifest and are compared after a restore. */
export const CHECK_TABLES = ["customers", "orders", "order_items", "payments", "products", "variants", "inventory_movements", "tickets", "appointments", "consents", "audit_logs", "_prisma_migrations"];

export async function rowCounts(databaseUrl) {
  const sql = CHECK_TABLES.map((t) => `select '${t}', count(*) from "${t}"`).join(" union all ");
  const out = await run("psql", ["--no-psqlrc", "-At", "-F", "\t", "-v", "ON_ERROR_STOP=1", "-d", databaseUrl, "-c", sql]);
  return Object.fromEntries(out.trim().split("\n").filter(Boolean).map((l) => { const [t, n] = l.split("\t"); return [t, Number(n)]; }));
}

export const sha256File = async (path) => {
  const { createReadStream } = await import("node:fs");
  return new Promise((resolve, reject) => {
    const h = createHash("sha256");
    createReadStream(path).on("data", (d) => h.update(d)).on("end", () => resolve(h.digest("hex"))).on("error", reject);
  });
};

/* ── Cloudflare R2 (S3 API, AWS Signature V4) ─────────────────────────── */

export function r2Config() {
  const account = env("R2_ACCOUNT_ID");
  const keyId = env("BACKUP_R2_ACCESS_KEY_ID", env("R2_ACCESS_KEY_ID"));
  const secret = env("BACKUP_R2_SECRET_ACCESS_KEY", env("R2_SECRET_ACCESS_KEY"));
  const bucket = env("BACKUP_BUCKET");
  return account && keyId && secret && bucket ? { account, keyId, secret, bucket, prefix: env("BACKUP_PREFIX", "db/") } : null;
}

const hex = (b) => createHash("sha256").update(b).digest("hex");
const hmac = (k, s) => createHmac("sha256", k).update(s).digest();

export function signS3(method, cfg, key, payloadHash, contentType, now = new Date()) {
  const host = `${cfg.account}.r2.cloudflarestorage.com`;
  const amzDate = now.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const day = amzDate.slice(0, 8);
  const uri = `/${cfg.bucket}/${key.split("/").map(encodeURIComponent).join("/")}`;
  const headers = { host, "x-amz-content-sha256": payloadHash, "x-amz-date": amzDate, ...(contentType && { "content-type": contentType }) };
  const signed = Object.keys(headers).sort();
  const canonical = [method, uri, "", ...signed.map((h) => `${h}:${headers[h]}`), "", signed.join(";"), payloadHash].join("\n");
  const scope = `${day}/auto/s3/aws4_request`;
  const toSign = ["AWS4-HMAC-SHA256", amzDate, scope, hex(canonical)].join("\n");
  const kSigning = hmac(hmac(hmac(hmac(`AWS4${cfg.secret}`, day), "auto"), "s3"), "aws4_request");
  const signature = createHmac("sha256", kSigning).update(toSign).digest("hex");
  const out = { "x-amz-content-sha256": payloadHash, "x-amz-date": amzDate, Authorization: `AWS4-HMAC-SHA256 Credential=${cfg.keyId}/${scope}, SignedHeaders=${signed.join(";")}, Signature=${signature}` };
  if (contentType) out["Content-Type"] = contentType;
  return { url: `https://${host}${uri}`, headers: out };
}

export async function putFile(cfg, key, path, contentType) {
  const { readFile } = await import("node:fs/promises");
  const body = await readFile(path);
  const req = signS3("PUT", cfg, key, hex(body), contentType);
  const res = await fetch(req.url, { method: "PUT", headers: req.headers, body, signal: AbortSignal.timeout(30 * 60_000) });
  if (!res.ok) throw new Error(`R2 upload of ${key} failed (${res.status}): ${(await res.text()).slice(0, 300)}`);
}

export async function putJson(cfg, key, value) {
  const body = Buffer.from(JSON.stringify(value, null, 2));
  const req = signS3("PUT", cfg, key, hex(body), "application/json");
  const res = await fetch(req.url, { method: "PUT", headers: req.headers, body, signal: AbortSignal.timeout(60_000) });
  if (!res.ok) throw new Error(`R2 upload of ${key} failed (${res.status})`);
}

export async function getObject(cfg, key) {
  const req = signS3("GET", cfg, key, "UNSIGNED-PAYLOAD");
  const res = await fetch(req.url, { headers: req.headers, signal: AbortSignal.timeout(30 * 60_000) });
  if (!res.ok) throw new Error(`R2 download of ${key} failed (${res.status})`);
  return Buffer.from(await res.arrayBuffer());
}
