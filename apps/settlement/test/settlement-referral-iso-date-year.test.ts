// spec/settlement/referralAccrual.md, "A complete immutable source snapshot is filed in ordinal-month order"
import { describe, expect, it } from "vitest";
import { calendarDate, isoOfDate } from "../src/referrals/periods.ts";

describe("referral calendar date round trip", () => {
  it("keeps a year below 100 in that year instead of shifting it to the 1900s", () => {
    const date = calendarDate("0099-01-02T03:04:05.006Z");
    expect(date).toEqual({ year: 99, month: 1, day: 2, millis: 11_045_006 });
    expect(date === undefined ? undefined : isoOfDate(date)).toBe("0099-01-02T03:04:05.006Z");
    expect(isoOfDate({ year: 0, month: 2, day: 29, millis: 0 })).toBe("0000-02-29T00:00:00.000Z");
  });

  it("keeps an ordinary recent date unchanged", () => {
    expect(isoOfDate({ year: 2026, month: 12, day: 18, millis: 0 })).toBe("2026-12-18T00:00:00.000Z");
  });
});
