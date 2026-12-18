// spec/settlement/referralAccrual.md, "A complete immutable source snapshot is filed in ordinal-month order"
import { describe, expect, it } from "vitest";
import { calendarDate, isoOfDate } from "../src/referrals/periods.ts";

describe("referral calendar dates", () => {
  it("writes back the year it read, even before 100", () => {
    for (const iso of ["0050-01-02T03:04:05.006Z", "0001-12-31T23:59:59.999Z", "2026-12-19T04:15:00.000Z"]) {
      const date = calendarDate(iso);
      expect(date).toBeDefined();
      expect(date === undefined ? undefined : isoOfDate(date)).toBe(iso);
    }
  });
});
