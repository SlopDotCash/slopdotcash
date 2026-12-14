// spec/settlement/referralAccrual.md, "A complete immutable source snapshot is filed in ordinal-month order"
import { assert, describe, it } from "@effect/vitest";
import { calendarDate, isoOfDate } from "../src/referrals/periods.ts";

describe("isoOfDate", () => {
  it("round-trips years below 100 instead of rendering them in the 1900s", () => {
    for (const iso of ["0099-06-15T00:00:00.000Z", "0001-01-01T00:00:00.000Z", "0000-02-29T12:30:45.123Z"]) {
      const date = calendarDate(iso);
      assert.notStrictEqual(date, undefined, iso);
      assert.strictEqual(isoOfDate(date!), iso);
    }
  });

  it("keeps the time of day and ordinary years unchanged", () => {
    assert.strictEqual(isoOfDate({ year: 99, month: 6, day: 15, millis: 3_723_004 }), "0099-06-15T01:02:03.004Z");
    assert.strictEqual(isoOfDate({ year: 2026, month: 6, day: 15, millis: 0 }), "2026-06-15T00:00:00.000Z");
    assert.strictEqual(isoOfDate(calendarDate("2026-11-01T00:00:00Z")!), "2026-11-01T00:00:00.000Z");
  });
});
