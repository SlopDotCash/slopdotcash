// spec/settlement/referralAccrual.md, "A complete immutable source snapshot is filed in ordinal-month order"
import { describe, expect, it } from "vitest";
import { calendarDate } from "../src/referrals/periods.ts";

describe("referral date reading", () => {
  it("reads a padded instant as that date", () => {
    expect(calendarDate(" 2026-12-21T01:02:03Z ")).toEqual({ year: 2026, month: 12, day: 21, millis: 3723000 });
    expect(calendarDate(" ")).toBeUndefined();
    expect(calendarDate(" 2026-13-21T01:02:03Z ")).toBeUndefined();
  });
});
