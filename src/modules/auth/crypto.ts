import { createHash, randomBytes, scrypt as scryptCb, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { hash as argonHash, verify as argonVerify } from "@node-rs/argon2";

/**
 * Passwords are hashed with Argon2id (DESIGN.md §10), OWASP parameters: 19 MiB, 2 passes, 1 lane.
 * Hashes made before M6 used scrypt; they still verify, and are replaced with Argon2id at the next
 * successful sign-in (needsRehash).
 */
// algorithm 2 = Argon2id (the package exports it as a const enum, which isolatedModules cannot import).
const ARGON = { algorithm: 2, memoryCost: 19_456, timeCost: 2, parallelism: 1 } as const;
const ARGON_PREFIX = `$argon2id$v=19$m=${ARGON.memoryCost},t=${ARGON.timeCost},p=${ARGON.parallelism}$`;

const scrypt = promisify(scryptCb) as (pw: string, salt: Buffer, len: number, opts: { N: number; r: number; p: number; maxmem: number }) => Promise<Buffer>;
const SCRYPT_MAXMEM = 64 * 1024 * 1024;

const normalise = (password: string) => password.normalize("NFKC");

export async function hashPassword(password: string): Promise<string> {
  return argonHash(normalise(password), ARGON);
}

/** A well-formed hash of a random password, verified when the account does not exist so timing does not reveal it. */
export const DUMMY_HASH = "$argon2id$v=19$m=19456,t=2,p=1$c2FsdHNhbHRzYWx0c2FsdA$9V5d8bXyS0yC5bJ0m8k9oQ3n2qWbXo0tGq3r1QnJx0U";

export async function verifyPassword(password: string, stored: string | null): Promise<boolean> {
  if (!stored) return false;
  if (stored.startsWith("$argon2")) {
    return argonVerify(stored, normalise(password)).catch(() => false);
  }
  const [alg, n, r, p, salt, hash] = stored.split("$");
  if (alg !== "scrypt" || !salt || !hash) return false;
  const expected = Buffer.from(hash, "base64url");
  const actual = await scrypt(normalise(password), Buffer.from(salt, "base64url"), expected.length, { N: Number(n), r: Number(r), p: Number(p), maxmem: SCRYPT_MAXMEM });
  return timingSafeEqual(actual, expected);
}

/** True for hashes made with scrypt or with other Argon2 parameters. */
export const needsRehash = (stored: string | null) => !!stored && !stored.startsWith(ARGON_PREFIX);

export const newToken = () => randomBytes(32).toString("base64url");
export const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");
