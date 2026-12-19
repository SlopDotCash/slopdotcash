// spec/backend/sponsorProgrammes.md, "A programme binds its sponsor, project, months, fee rate, rules digest, and signed terms"
import { describe, expect, it } from "vitest";
import { defaultStartMonth } from "../src/screens/public/sponsorProgrammeAmounts.ts";

describe("sponsor programme default start month", () => {
  it("writes the current month as YYYY-MM", () => {
    expect(defaultStartMonth(Date.UTC(2026, 11, 19))).toBe("2026-12");
    expect(defaultStartMonth(Date.UTC(2027, 0, 1))).toBe("2027-01");
  });

  it("pads a year below 1000 to four digits", () => {
    expect(defaultStartMonth(Date.UTC(999, 0, 15))).toBe("0999-01");
  });

  it("reads an unmeasurable time as no start month, not NaN-NaN", () => {
    expect(defaultStartMonth(Number.NaN)).toBe("");
    expect(defaultStartMonth(Number.POSITIVE_INFINITY)).toBe("");
    expect(defaultStartMonth(Number.NEGATIVE_INFINITY)).toBe("");
  });
});
