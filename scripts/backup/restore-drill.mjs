// Restore drill (DESIGN.md §10: quarterly; §14: "backup restore drill succeeds").
//
//   node scripts/backup/restore-drill.mjs                 newest archive in BACKUP_DIR
//   node scripts/backup/restore-drill.mjs --file x.dump   a given archive
//   node scripts/backup/restore-drill.mjs --from-r2       the newest archive in R2 (latest.json)
//   add --keep to leave the scratch database for inspection
//
// Restores into a new scratch database on DRILL_DATABASE_URL's server (default: DATABASE_URL's server),
// then checks: the archive's sha256, every table's row count against the manifest, the migrations, and the
// order-total rule. Writes a report to BACKUP_DIR/drills/ and exits non-zero if anything does not match.
// It never touches the source database.
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { env, fail, getObject, log, r2Config, rowCounts, run, sha256File } from "./lib.mjs";

const DIR = path.resolve(env("BACKUP_DIR", ".data/backups"));
const arg = (name) => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : undefined; };

async function pickArchive() {
  if (process.argv.includes("--from-r2")) {
    const r2 = r2Config();
    if (!r2) throw new Error("--from-r2 needs BACKUP_BUCKET and R2 credentials");
    const latest = JSON.parse((await getObject(r2, `${r2.prefix}latest.json`)).toString("utf8"));
    await mkdir(path.join(DIR, "downloaded"), { recursive: true });
    const file = path.join(DIR, "downloaded", latest.file);
    await writeFile(file, await getObject(r2, latest.key));
    return { file, manifest: latest };
  }
  let file = arg("--file");
  if (!file) {
    const dumps = (await readdir(DIR)).filter((f) => /^luxe-echo-\d{8}T\d{6}Z\.dump$/.test(f)).sort();
    if (!dumps.length) throw new Error(`No archive in ${DIR}. Run the backup first.`);
    file = path.join(DIR, dumps.at(-1));
  }
  const manifest = JSON.parse(await readFile(`${file}.json`, "utf8").catch(() => "null"));
  if (!manifest) throw new Error(`No manifest next to ${file}`);
  return { file: path.resolve(file), manifest };
}

function scratchUrls(stamp) {
  const base = new URL(env("DRILL_DATABASE_URL", env("DATABASE_URL")));
  const name = `luxe_restore_drill_${stamp}`;
  const admin = new URL(base); admin.pathname = "/postgres";
  const scratch = new URL(base); scratch.pathname = `/${name}`;
  return { name, admin: admin.toString(), scratch: scratch.toString() };
}

async function main() {
  const started = Date.now();
  const { file, manifest } = await pickArchive();
  const stamp = new Date().toISOString().replace(/\D/g, "").slice(0, 14);
  const db = scratchUrls(stamp);
  const report = { archive: path.basename(file), backupCreatedAt: manifest.createdAt, drillAt: new Date().toISOString(), database: db.name, checks: [], ok: false };
  const check = (name, ok, detail) => { report.checks.push({ name, ok, ...(detail && { detail }) }); log(ok ? "drill.check_passed" : "drill.check_failed", { name, ...detail }); };

  const sha = await sha256File(file);
  check("archive checksum", sha === manifest.sha256, sha === manifest.sha256 ? undefined : { expected: manifest.sha256, actual: sha });

  await run("psql", ["--no-psqlrc", "-v", "ON_ERROR_STOP=1", "-d", db.admin, "-c", `create database "${db.name}"`]);
  try {
    const t0 = Date.now();
    await run("pg_restore", ["--no-owner", "--no-privileges", "--exit-on-error", `--dbname=${db.scratch}`, file]);
    report.restoreSeconds = Math.round((Date.now() - t0) / 1000);
    check("restore completed", true, { seconds: report.restoreSeconds });

    const counts = await rowCounts(db.scratch);
    const mismatched = Object.entries(manifest.rowCounts).filter(([t, n]) => counts[t] !== n).map(([t, n]) => ({ table: t, expected: n, restored: counts[t] }));
    check("row counts match the manifest", mismatched.length === 0, mismatched.length ? { mismatched } : { tables: Object.keys(counts).length });

    const failedMigrations = Number((await run("psql", ["--no-psqlrc", "-At", "-d", db.scratch, "-c", "select count(*) from _prisma_migrations where finished_at is null or rolled_back_at is not null"])).trim());
    check("all migrations applied", failedMigrations === 0, { unfinished: failedMigrations });

    const badTotals = Number((await run("psql", ["--no-psqlrc", "-At", "-d", db.scratch, "-c", "select count(*) from orders where grand_total <> subtotal - discount_total + shipping_total + tax_total"])).trim());
    check("order totals add up", badTotals === 0, { orders: badTotals });

    const negativeStock = Number((await run("psql", ["--no-psqlrc", "-At", "-d", db.scratch, "-c", "select count(*) from variants where stock < 0"])).trim());
    check("no negative stock", negativeStock === 0, { variants: negativeStock });
  } catch (err) {
    check("restore completed", false, { err: String(err).slice(0, 1000) });
  } finally {
    if (!process.argv.includes("--keep")) await run("psql", ["--no-psqlrc", "-d", db.admin, "-c", `drop database if exists "${db.name}"`]).catch((e) => fail("drill.cleanup_failed", { err: String(e) }));
  }

  report.ok = report.checks.every((c) => c.ok);
  report.seconds = Math.round((Date.now() - started) / 1000);
  await mkdir(path.join(DIR, "drills"), { recursive: true });
  const out = path.join(DIR, "drills", `drill-${stamp}.json`);
  await writeFile(out, JSON.stringify(report, null, 2));
  log(report.ok ? "drill.passed" : "drill.failed", { report: out, seconds: report.seconds });
  if (!report.ok) process.exit(1);
}

main().catch((err) => {
  fail("drill.failed", { err: String(err) });
  process.exit(1);
});
