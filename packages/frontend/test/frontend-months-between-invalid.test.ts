import { describe, expect, it } from "vitest";
import { monthsBetween } from "../src/screens/funding/awards/month.ts";

describe("months between", () => {
  it("a period that is not a month names no months", () => {
    expect(monthsBetween("2026-13", "2027-01")).toEqual([]);
    expect(monthsBetween("2026-11", "garbage")).toEqual([]);
    expect(monthsBetween("2026-11", "2027-01")).toEqual(["2026-11", "2026-12", "2027-01"]);
  });
});
