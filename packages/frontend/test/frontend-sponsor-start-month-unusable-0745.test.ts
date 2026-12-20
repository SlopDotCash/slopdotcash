import { describe, expect, it } from "vitest";
import { defaultStartMonth } from "../src/screens/public/sponsorProgrammeAmounts.ts";

describe("sponsor programme start month", () => {
  it("names the current month in UTC", () => {
    expect(defaultStartMonth(Date.UTC(2026, 11, 20))).toBe("2026-12");
    expect(defaultStartMonth(Date.UTC(999, 0, 15))).toBe("0999-01");
  });

  it("is blank for an unusable time instead of NaN-NaN", () => {
    expect(defaultStartMonth(Number.NaN)).toBe("");
    expect(defaultStartMonth(Number.POSITIVE_INFINITY)).toBe("");
  });
});
