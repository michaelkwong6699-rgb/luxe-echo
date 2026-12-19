import { describe, expect, it } from "vitest";
import { SEED_AUTOMATIONS, SEED_MACROS, SEED_SEGMENTS, DEV_LEADS, DEV_TICKETS } from "../crm";
import { rulesSchema } from "@/modules/crm/rules";
import { automationInputSchema } from "@/modules/crm/automations";
import { macroSchema } from "@/modules/crm/tickets";
import { availabilitySchema } from "@/modules/crm/appointments";
import { DEFAULT_AVAILABILITY } from "@/modules/crm/defaults";
import { STAGES } from "@/modules/crm/leads";

describe("CRM seed", () => {
  it("has valid saved replies", () => {
    for (const m of SEED_MACROS) expect(macroSchema.safeParse(m).success, m.name).toBe(true);
  });
  it("has valid segment rules", () => {
    for (const s of SEED_SEGMENTS) expect(rulesSchema.safeParse(s.rules).success, s.name).toBe(true);
  });
  it("ships every automation disabled and valid", () => {
    for (const a of SEED_AUTOMATIONS) {
      const parsed = automationInputSchema.safeParse({ ...a, enabled: false });
      expect(parsed.success, `${a.name}: ${JSON.stringify(parsed.error?.issues)}`).toBe(true);
    }
  });
  it("has valid default opening hours", () => {
    expect(availabilitySchema.safeParse(DEFAULT_AVAILABILITY).success).toBe(true);
  });
  it("keeps dev samples on example.com sample clients", () => {
    for (const r of [...DEV_LEADS, ...DEV_TICKETS]) expect(r.email).toMatch(/^sample\.client\d+@example\.com$/);
    for (const l of DEV_LEADS) expect(STAGES).toContain(l.stage);
  });
});
