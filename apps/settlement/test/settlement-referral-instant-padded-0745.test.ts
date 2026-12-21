import { describe, expect, it } from "vitest";
import { calendarDate } from "../src/referrals/periods.ts";

describe("referral instants", () => {
  it("reads a padded instant as the date", () => {
    expect(calendarDate(" 2026-12-21T01:02:03Z ")).toEqual({ year: 2026, month: 12, day: 21, millis: 3723000 });
    expect(calendarDate(" 2026-02-30T01:02:03Z ")).toBeUndefined();
    expect(calendarDate("  ")).toBeUndefined();
  });
});
