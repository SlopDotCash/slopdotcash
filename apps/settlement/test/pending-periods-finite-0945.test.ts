// spec/settlement/referralAccrual.md, "A complete immutable source snapshot is filed in ordinal-month order"
import { describe, expect, it } from "vitest";
import { parsePeriod, type Period } from "../src/kernels/calendar.ts";
import { pendingPeriods } from "../src/referrals/periods.ts";

describe("pending referral periods", () => {
  it("needs a valid period and a finite clock", () => {
    const november = parsePeriod("2026-11");
    if (november === undefined) throw new Error("fixture period");
    expect(pendingPeriods(november, Date.parse("2027-01-15T00:00:00.000Z"))).toEqual([202611, 202612]);
    expect(pendingPeriods(202613 as Period, Date.parse("2027-01-15T00:00:00.000Z"))).toEqual([]);
    expect(pendingPeriods(november, Number.POSITIVE_INFINITY)).toEqual([]);
    expect(pendingPeriods(november, Number.NaN)).toEqual([]);
  });
});
