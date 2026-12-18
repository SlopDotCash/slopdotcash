// spec/backend/backlogRule.md, "Fifty or more waiting pull requests take a project out of rotation"
import { describe, expect, it } from "vitest";
import { securityOnly } from "../src/projects/backlogRule.ts";

describe("securityOnly instant", () => {
  it("falls back to the monthly cap instead of throwing on an unusable instant", () => {
    const project = { securityBounty: {}, reward: { monthlyCapMinor: "0", cycleCaps: [{ cycleId: "2026-12", monthlyCapMinor: "5" }] } };
    expect(securityOnly(project, Number.NaN)).toBe(true);
    expect(securityOnly(project, Number.POSITIVE_INFINITY)).toBe(true);
    expect(securityOnly(project, Date.UTC(2026, 11, 15))).toBe(false);
  });
});
