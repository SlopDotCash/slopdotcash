// spec/settlement/referralAccrual.md, "A complete immutable source snapshot is filed in ordinal-month order"
import { describe, expect, it } from "vitest";
import { calendarDate } from "../src/referrals/periods.ts";

describe("calendarDate whitespace", () => {
  it("reads an instant spelled with surrounding whitespace", () => {
    expect(calendarDate(" 2026-12-17T01:02:03.250Z\n")).toEqual({ year: 2026, month: 12, day: 17, millis: 3_723_250 });
    expect(calendarDate("2026-12-17T01:02:03Z")).toEqual({ year: 2026, month: 12, day: 17, millis: 3_723_000 });
  });
  it("still refuses a non-canonical or blank instant", () => {
    expect(calendarDate(" 2026-02-30T01:02:03Z ")).toBeUndefined();
    expect(calendarDate("   ")).toBeUndefined();
  });
});
