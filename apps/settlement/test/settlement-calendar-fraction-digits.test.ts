import { describe, expect, it } from "vitest";
import { calendarDate, periodOfInstant } from "../src/referrals/periods.ts";

describe("calendar instant fraction digits", () => {
  it("reads an instant written with microsecond digits", () => {
    expect(calendarDate("2026-12-16T01:02:03.123456Z")).toEqual({ year: 2026, month: 12, day: 16, millis: 3723123 });
    expect(periodOfInstant("2026-12-16T01:02:03.123456Z")).toBe(202612);
    expect(calendarDate("2026-12-16T01:02:03.5Z")?.millis).toBe(3723500);
    expect(calendarDate("2026-02-30T01:02:03.123456Z")).toBeUndefined();
  });
});
