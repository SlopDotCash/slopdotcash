// spec/settlement/referralAccrual.md, "A complete immutable source snapshot is filed in ordinal-month order"
import { describe, expect, it } from "vitest";
import { calendarDate, isoOfDate } from "../src/referrals/periods.ts";

describe("isoOfDate year", () => {
  it("writes back the same instant calendarDate read, even for a two-digit year", () => {
    const date = calendarDate("0099-06-15T12:00:00.000Z");
    expect(date).toBeDefined();
    expect(isoOfDate(date!)).toBe("0099-06-15T12:00:00.000Z");
    expect(isoOfDate(calendarDate("2026-06-15T12:00:00.000Z")!)).toBe("2026-06-15T12:00:00.000Z");
  });
});
