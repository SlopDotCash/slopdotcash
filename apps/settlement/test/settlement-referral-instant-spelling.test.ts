// spec/settlement/referralAccrual.md, "A complete immutable source snapshot is filed in ordinal-month order"
import { assert, describe, it } from "@effect/vitest";
import { calendarDate, periodOfInstant } from "../src/referrals/periods.ts";

const citation =
  'spec/settlement/referralAccrual.md, "A complete immutable source snapshot is filed in ordinal-month order"';

describe("calendarDate instant spellings", () => {
  it(`reads a zero offset and trailing-zero fraction as the same UTC instant (${citation})`, () => {
    assert.deepStrictEqual(
      {
        plain: calendarDate("2026-11-16T12:00:00.123Z"),
        zeroOffset: calendarDate("2026-11-16T12:00:00.123+00:00"),
        trailingZeros: calendarDate("2026-11-16T12:00:00.123000Z"),
        period: periodOfInstant("2026-11-30T23:59:59.999000+00:00"),
        nonzeroTail: calendarDate("2026-11-16T12:00:00.123456Z"),
        nonzeroOffset: calendarDate("2026-11-16T12:00:00+02:00"),
        rolledOver: calendarDate("2026-02-31T12:00:00+00:00"),
      },
      {
        plain: { year: 2026, month: 11, day: 16, millis: 43_200_123 },
        zeroOffset: { year: 2026, month: 11, day: 16, millis: 43_200_123 },
        trailingZeros: { year: 2026, month: 11, day: 16, millis: 43_200_123 },
        period: 202611,
        nonzeroTail: undefined,
        nonzeroOffset: undefined,
        rolledOver: undefined,
      },
    );
  });
});
