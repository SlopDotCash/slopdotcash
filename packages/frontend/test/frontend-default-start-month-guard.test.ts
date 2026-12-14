// spec/backend/sponsorProgrammes.md, "A programme binds its sponsor, project, months, fee rate, rules digest, and signed terms"
import { describe, expect, it } from "vitest";
import { defaultStartMonth } from "../src/screens/public/sponsorProgrammeAmounts.ts";

describe("defaultStartMonth", () => {
  it("names the current UTC month as YYYY-MM", () => {
    expect(defaultStartMonth(Date.UTC(2026, 11, 14))).toBe("2026-12");
    expect(defaultStartMonth(Date.UTC(999, 0, 1))).toBe("0999-01");
  });

  it("never names an unmeasurable month", () => {
    expect(defaultStartMonth(NaN)).toBe("1970-01");
    expect(defaultStartMonth(Infinity)).toBe("1970-01");
    expect(defaultStartMonth(-Infinity)).toBe("1970-01");
  });
});
