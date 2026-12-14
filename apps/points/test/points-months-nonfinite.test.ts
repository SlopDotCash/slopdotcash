// spec/points/quotaRecovery.md, "Only trusted production runs can restore the original campaign"
import { describe, expect, it } from "vitest";
import { censusParts, nextMonthStart, secondFloor } from "../src/corrections/collect/months.ts";

describe("month boundaries", () => {
  it("finds the next month start and splits a census range by month", () => {
    expect(nextMonthStart(0)).toBe(2678400000);
    expect(censusParts(0, 2678400000)).toEqual([{ from: 0, to: 2678400000 }]);
    expect(secondFloor(1500)).toBe(1000);
  });

  it("does not recurse or loop on a non-finite or reversed range", () => {
    expect(Number.isNaN(nextMonthStart(Number.NaN))).toBe(true);
    expect(nextMonthStart(Number.POSITIVE_INFINITY)).toBe(Number.POSITIVE_INFINITY);
    expect(censusParts(Number.NaN, 1000)).toEqual([]);
    expect(censusParts(0, Number.POSITIVE_INFINITY)).toEqual([]);
    expect(censusParts(1000, 1000)).toEqual([]);
    expect(secondFloor(Number.NaN)).toBe(0);
    expect(secondFloor(-1500)).toBe(-2000);
  });

  it("returns the next month start for a far-future finite instant", () => {
    expect(nextMonthStart(Date.UTC(3000, 0, 15))).toBe(Date.UTC(3000, 1, 1));
    expect(nextMonthStart(8.64e15)).toBeGreaterThan(8.64e15);
  });
});
