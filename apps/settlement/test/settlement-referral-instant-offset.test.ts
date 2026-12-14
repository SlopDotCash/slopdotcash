// spec/settlement/referralAccrual.md, "A complete immutable source snapshot is filed in ordinal-month order"
import { describe, expect, it } from "vitest";
import { calendarDate, periodOfInstant } from "../src/referrals/periods.ts";

const citation = `spec/settlement/referralAccrual.md, "A complete immutable source snapshot is filed in ordinal-month order"`;

describe("calendarDate", () => {
  it(`reads a referral instant with a zero offset (${citation})`, () => {
    expect(calendarDate("2026-11-02T03:04:05.123Z")?.day).toBe(2);
    expect(calendarDate("2026-11-02T03:04:05.123+00:00")?.day).toBe(2);
    expect(calendarDate("2026-11-02T03:04:05.123000Z")?.millis).toBe(calendarDate("2026-11-02T03:04:05.123Z")?.millis);
    expect(periodOfInstant("2026-11-30T23:59:59+00:00")).toBe(202611);
    expect(calendarDate("2026-11-02T03:04:05+01:00")).toBeUndefined();
    expect(calendarDate("2026-11-02T03:04:05.1234Z")).toBeUndefined();
    expect(calendarDate("2026-02-30T03:04:05Z")).toBeUndefined();
  });
});
