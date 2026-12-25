// spec/settlement/monthly.md, "The owner may finalize early; the coordinator freezes at the cutoff unless the default is off"
import { describe, expect, it } from "vitest";
import { secondsOf } from "../src/screens/funding/awards/month.ts";

describe("secondsOf calendar day", () => {
  it.each([
    "2027-02-30T00:00:00.000Z",
    "2027-02-29T00:00:00.000Z",
    "2027-04-31T23:59:59.000Z",
    "2027-02-30",
  ])("refuses the nonexistent calendar day %j instead of rolling into the next month", (value) => {
    expect(secondsOf(value)).toBe(0);
  });

  it.each([
    ["2028-02-29T00:00:00.000Z", Math.floor(Date.parse("2028-02-29T00:00:00.000Z") / 1000)],
    ["2027-12-01T00:00:00.000Z", 1827619200],
    ["2026-12-02T12:00:00.000Z", 1796212800],
  ])("keeps the valid instant %j", (value, expected) => {
    expect(secondsOf(value)).toBe(expected);
  });

  it("keeps the null and unparseable fallback", () => {
    expect(secondsOf(null)).toBe(0);
    expect(secondsOf("not a date")).toBe(0);
  });
});
