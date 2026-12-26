import { assert, describe, it } from "@effect/vitest";
import { calendarDate, isoOfDate } from "../src/referrals/periods.ts";

describe("referral period dates", () => {
  it('a filed date round-trips through its calendar date, including years below 100 (spec/settlement/referralAccrual.md, "A complete immutable source snapshot is filed in ordinal-month order")', () => {
    for (const iso of ["0001-06-15T12:00:00.000Z", "0099-01-01T00:00:00.000Z", "0100-01-01T00:00:00.000Z", "2026-11-01T00:00:00.000Z"]) {
      const date = calendarDate(iso);
      assert.isDefined(date);
      assert.strictEqual(isoOfDate(date), iso);
    }
  });
});
