// spec/settlement/referralAccrual.md, "A complete immutable source snapshot is filed in ordinal-month order"
import { describe, expect, it } from "vitest";
import { isoOfDate } from "../src/referrals/periods.ts";

describe("isoOfDate", () => {
  it("names the day it is given, including a year below 100", () => {
    expect(isoOfDate({ year: 2026, month: 2, day: 28, millis: 0 })).toBe("2026-02-28T00:00:00.000Z");
    expect(isoOfDate({ year: 99, month: 1, day: 2, millis: 3 })).toBe("0099-01-02T00:00:00.003Z");
    expect(isoOfDate({ year: 2024, month: 2, day: 29, millis: 86_399_999 })).toBe("2024-02-29T23:59:59.999Z");
  });

  it("refuses a day or time that does not exist instead of rolling into the next one", () => {
    expect(() => isoOfDate({ year: 2026, month: 2, day: 30, millis: 0 })).toThrow(RangeError);
    expect(() => isoOfDate({ year: 2026, month: 13, day: 1, millis: 0 })).toThrow(RangeError);
    expect(() => isoOfDate({ year: 2026, month: 1, day: 1, millis: 86_400_000 })).toThrow(RangeError);
    expect(() => isoOfDate({ year: 2026, month: 1, day: 1.5, millis: 0 })).toThrow(RangeError);
  });
});
