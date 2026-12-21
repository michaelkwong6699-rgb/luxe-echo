import { describe, expect, it } from "vitest";
import { databaseUrl } from "../db";

describe("database pool on Vercel", () => {
  const url = "postgresql://app:pw@db.example.eu-central-1.rds.amazonaws.com:5432/luxe?sslmode=require";

  it("leaves the URL alone outside Vercel", () => {
    expect(databaseUrl({ DATABASE_URL: url })).toBeUndefined();
  });

  it("gives each function instance a small pool, keeping the TLS setting", () => {
    const u = new URL(databaseUrl({ DATABASE_URL: url, VERCEL: "1" })!);
    expect(u.searchParams.get("connection_limit")).toBe("3");
    expect(u.searchParams.get("pool_timeout")).toBe("15");
    expect(u.searchParams.get("sslmode")).toBe("require");
    expect(new URL(databaseUrl({ DATABASE_URL: url, VERCEL: "1", DB_POOL_SIZE: "5" })!).searchParams.get("connection_limit")).toBe("5");
  });

  it("respects a connection_limit already in DATABASE_URL", () => {
    expect(new URL(databaseUrl({ DATABASE_URL: `${url}&connection_limit=8`, VERCEL: "1" })!).searchParams.get("connection_limit")).toBe("8");
  });
});
