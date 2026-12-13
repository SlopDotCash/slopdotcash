// spec/settlement/referralAccrual.md, "A complete immutable source snapshot is filed in ordinal-month order"
import { describe, expect, it } from "vitest";
import { parsePeriod } from "../src/kernels/calendar.ts";
import { closedBy, pendingPeriods } from "../src/referrals/periods.ts";

describe("pending referral periods", () => {
  it("a non-finite now closes no period instead of walking to year 9999", () => {
    const period = parsePeriod("2026-11");
    expect(period).toBeDefined();
    expect(pendingPeriods(period!, Number.POSITIVE_INFINITY)).toEqual([]);
    expect(pendingPeriods(period!, Number.NaN)).toEqual([]);
    expect(closedBy(period!, Number.POSITIVE_INFINITY)).toBe(false);
    expect(closedBy(period!, Number.NaN)).toBe(false);
  });

  it("a finite now still lists the closed periods", () => {
    const period = parsePeriod("2026-11");
    expect(pendingPeriods(period!, Date.parse("2027-01-15T00:00:00.000Z"))).toEqual([202611, 202612]);
    expect(closedBy(period!, Date.parse("2027-01-15T00:00:00.000Z"))).toBe(true);
  });
});
