// spec/settlement/referralAccrual.md, "A complete immutable source snapshot is filed in ordinal-month order"
import { describe, expect, it } from "vitest";
import { parsePeriod } from "../src/kernels/calendar.ts";
import { pendingPeriods } from "../src/referrals/periods.ts";

describe("settlement referral pending periods", () => {
  it("a non-finite clock does not run the calendar to its end", () => {
    const next = parsePeriod("2026-11");
    if (next === undefined) throw new Error("fixture period");
    expect(() => pendingPeriods(next, Number.POSITIVE_INFINITY)).toThrow(RangeError);
    expect(() => pendingPeriods(next, Number.NEGATIVE_INFINITY)).toThrow(RangeError);
    expect(() => pendingPeriods(next, Number.NaN)).toThrow(RangeError);
    expect(pendingPeriods(next, Date.UTC(2027, 0, 15))).toHaveLength(2);
  });
});
