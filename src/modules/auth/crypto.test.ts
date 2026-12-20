import { scrypt as scryptCb, randomBytes } from "node:crypto";
import { promisify } from "node:util";
import { describe, expect, it } from "vitest";
import { DUMMY_HASH, hashPassword, needsRehash, verifyPassword } from "./crypto";

const scrypt = promisify(scryptCb) as (pw: string, salt: Buffer, len: number, o: object) => Promise<Buffer>;

describe("password hashing", () => {
  it("hashes with Argon2id and verifies", async () => {
    const h = await hashPassword("correct horse battery");
    expect(h.startsWith("$argon2id$v=19$m=19456,t=2,p=1$")).toBe(true);
    expect(await verifyPassword("correct horse battery", h)).toBe(true);
    expect(await verifyPassword("wrong", h)).toBe(false);
    expect(needsRehash(h)).toBe(false);
  });

  it("still verifies pre-M6 scrypt hashes and marks them for rehashing", async () => {
    const salt = randomBytes(16);
    const hash = await scrypt("legacy-pass".normalize("NFKC"), salt, 32, { N: 2 ** 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 });
    const stored = ["scrypt", 32768, 8, 1, salt.toString("base64url"), hash.toString("base64url")].join("$");
    expect(await verifyPassword("legacy-pass", stored)).toBe(true);
    expect(await verifyPassword("nope", stored)).toBe(false);
    expect(needsRehash(stored)).toBe(true);
  });

  it("the dummy hash is well-formed and never matches", async () => {
    expect(await verifyPassword("", DUMMY_HASH)).toBe(false);
    expect(await verifyPassword("anything", DUMMY_HASH)).toBe(false);
    expect(await verifyPassword("x", null)).toBe(false);
  });
});
