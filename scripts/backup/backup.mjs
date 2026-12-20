// Daily full backup of the database (DESIGN.md §10: daily full + WAL, kept 30 days).
//
//   node scripts/backup/backup.mjs            one backup now
//   node scripts/backup/backup.mjs --daemon   one backup every day at BACKUP_AT (UTC, default 02:30)
//
// Writes a pg_dump custom-format archive and a manifest (sha256, row counts, migrations) to BACKUP_DIR,
// uploads both to R2 when BACKUP_BUCKET and R2 credentials are set, and removes local archives older than
// BACKUP_RETENTION_DAYS (30). Remote archives expire through the bucket's lifecycle rule (docs/operations.md).
// Point-in-time recovery between daily backups comes from WAL: Neon's history retention, or WAL archiving on a
// self-hosted server.
import { mkdir, readdir, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { CHECK_TABLES, env, fail, log, putFile, putJson, r2Config, rowCounts, run, sha256File } from "./lib.mjs";

const DATABASE_URL = env("BACKUP_DATABASE_URL", env("DATABASE_URL"));
const DIR = path.resolve(env("BACKUP_DIR", ".data/backups"));
const RETENTION_DAYS = Number(env("BACKUP_RETENTION_DAYS", "30"));

export async function backupOnce(now = new Date()) {
  if (!DATABASE_URL) throw new Error("DATABASE_URL (or BACKUP_DATABASE_URL) is not set");
  await mkdir(DIR, { recursive: true });
  const stamp = now.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
  const name = `luxe-echo-${stamp}.dump`;
  const file = path.join(DIR, name);
  const started = Date.now();
  // Row counts first, then the dump: the manifest describes a state the archive is at least as new as.
  const counts = await rowCounts(DATABASE_URL);
  await run("pg_dump", ["--format=custom", "--compress=6", "--no-owner", "--no-privileges", `--file=${file}`, `--dbname=${DATABASE_URL}`]);
  const { size } = await stat(file);
  const manifest = { file: name, createdAt: now.toISOString(), bytes: size, sha256: await sha256File(file), tables: CHECK_TABLES, rowCounts: counts, pgDump: (await run("pg_dump", ["--version"])).trim(), seconds: Math.round((Date.now() - started) / 1000) };
  await writeFile(`${file}.json`, JSON.stringify(manifest, null, 2));
  log("backup.created", { file: name, bytes: size, seconds: manifest.seconds });

  const r2 = r2Config();
  if (r2) {
    const day = now.toISOString().slice(0, 10);
    await putFile(r2, `${r2.prefix}${day}/${name}`, file, "application/octet-stream");
    await putJson(r2, `${r2.prefix}${day}/${name}.json`, manifest);
    await putJson(r2, `${r2.prefix}latest.json`, { ...manifest, key: `${r2.prefix}${day}/${name}` });
    log("backup.uploaded", { bucket: r2.bucket, key: `${r2.prefix}${day}/${name}` });
  } else {
    log("backup.local_only", { note: "Set BACKUP_BUCKET and R2 credentials to keep a copy off the server." });
  }

  const cutoff = now.getTime() - RETENTION_DAYS * 86_400_000;
  for (const f of await readdir(DIR)) {
    if (!/^luxe-echo-\d{8}T\d{6}Z\.dump(\.json)?$/.test(f)) continue;
    const p = path.join(DIR, f);
    if ((await stat(p)).mtimeMs < cutoff) {
      await rm(p);
      log("backup.pruned", { file: f });
    }
  }
  return manifest;
}

function msUntilNext(at, now = new Date()) {
  const [h, m] = at.split(":").map(Number);
  const next = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), h, m));
  if (next <= now) next.setUTCDate(next.getUTCDate() + 1);
  return next.getTime() - now.getTime();
}

async function main() {
  if (!process.argv.includes("--daemon")) return void (await backupOnce());
  const at = env("BACKUP_AT", "02:30");
  if (!/^\d{2}:\d{2}$/.test(at)) throw new Error("BACKUP_AT must be HH:MM (UTC)");
  log("backup.daemon_started", { at, dir: DIR, retentionDays: RETENTION_DAYS });
  for (;;) {
    await new Promise((r) => setTimeout(r, msUntilNext(at)));
    await backupOnce().catch((err) => fail("backup.failed", { err: String(err) }));
  }
}

main().catch((err) => {
  fail("backup.failed", { err: String(err) });
  process.exit(1);
});
