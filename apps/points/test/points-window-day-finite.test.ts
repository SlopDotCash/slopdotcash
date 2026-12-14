// spec/points/window.md, "A window spans exactly 35 days and never moves back"
import { describe, expect, it } from "vitest";
import { dayOf, mergedDay, upperDay } from "../src/window/days.ts";

describe("window days", () => {
  it("names no window day from a non-finite instant", () => {
    expect(upperDay(Number.NaN)).toBe(0);
    expect(upperDay(Number.POSITIVE_INFINITY)).toBe(0);
    expect(upperDay(-1)).toBe(0);
    expect(upperDay(86400000)).toBe(1);
    expect(dayOf(10, 1000, Number.NaN)).toBe(10);
    expect(dayOf(Number.NaN, 1000, 1000)).toBe(0);
    expect(dayOf(10, 1000, 1000)).toBe(10);
    expect(mergedDay(5, Number.NaN, 100)).toBe(5);
    expect(mergedDay(5, 100, Number.POSITIVE_INFINITY)).toBe(5);
    expect(mergedDay(5, 50, 100)).toBe(6);
  });
});
