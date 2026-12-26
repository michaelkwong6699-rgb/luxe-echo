import { describe, expect, it } from "vitest";
import { redisConfigured } from "../redis";
import { cronAuthorized as authorized } from "../security/cron";
import { CRON_GROUPS, SCHEDULED_TASKS, WORKER_SCHEDULES } from "../../modules/jobs/maintenance";
import { bootstrapInput } from "../../../scripts/staff-bootstrap";
import vercelJson from "../../../vercel.json";
import { isProductionHost } from "../seo";

describe("Vercel-only beta mode", () => {
  it("has Redis everywhere except on Vercel without REDIS_URL", () => {
    expect(redisConfigured({})).toBe(true); // local default: redis://localhost:6379
    expect(redisConfigured({ VERCEL: "1" })).toBe(false);
    expect(redisConfigured({ VERCEL: "1", REDIS_URL: "rediss://default:x@eu1.upstash.io:6379" })).toBe(true);
  });

  it("lets only Vercel Cron's bearer secret run jobs", () => {
    expect(authorized("Bearer s3cret-value", "s3cret-value")).toBe(true);
    expect(authorized("Bearer wrong", "s3cret-value")).toBe(false);
    expect(authorized(null, "s3cret-value")).toBe(false);
    expect(authorized("Bearer ", "")).toBe(false); // no secret configured: nobody
    expect(authorized("Bearer undefined", undefined)).toBe(false);
  });

  it("schedules every task exactly once, on the worker and in a cron group, and vercel.json calls each group", () => {
    const tasks = Object.keys(SCHEDULED_TASKS).sort();
    expect(WORKER_SCHEDULES.map(([n]) => n).sort()).toEqual(tasks);
    expect(Object.values(CRON_GROUPS).flat().sort()).toEqual(tasks);
    expect(vercelJson.crons.map((c) => c.path).sort()).toEqual(Object.keys(CRON_GROUPS).map((g) => `/api/cron/${g}`).sort());
  });

  it("bootstraps the first owner only from a real address and a long password", () => {
    expect(bootstrapInput({ BOOTSTRAP_OWNER_EMAIL: " Owner@LuxeEcho.com ", BOOTSTRAP_OWNER_PASSWORD: "a-long-password!" })).toEqual({ email: "owner@luxeecho.com", password: "a-long-password!" });
    expect(bootstrapInput({ BOOTSTRAP_OWNER_EMAIL: "owner@luxeecho.com", BOOTSTRAP_OWNER_PASSWORD: "short" })).toHaveProperty("error");
    expect(bootstrapInput({ BOOTSTRAP_OWNER_EMAIL: "owner@luxeecho.test", BOOTSTRAP_OWNER_PASSWORD: "a-long-password!" })).toHaveProperty("error");
    expect(bootstrapInput({ BOOTSTRAP_OWNER_PASSWORD: "a-long-password!" })).toHaveProperty("error");
  });

  it("keeps crawlers off everything but the real domain", () => {
    expect(isProductionHost("https://luxeecho.com")).toBe(true);
    expect(isProductionHost("https://www.luxeecho.com")).toBe(true);
    expect(isProductionHost("https://luxe-echo.vercel.app")).toBe(false);
    expect(isProductionHost("https://staging.luxeecho.com")).toBe(false);
  });
});
