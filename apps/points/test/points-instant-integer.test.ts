// spec/points/periods.md, "An instant is a UTC month and day, and a period is the month of occurrence"
import { describe, expect, it } from "vitest";
import { isInstant } from "../src/kernels/records/instants.ts";

describe("isInstant", () => {
  it("accepts only whole month-and-day encodings", () => {
    expect(isInstant(2432000)).toBe(true);
    expect(isInstant(2432029)).toBe(true);
    expect(isInstant(2432030)).toBe(false);
    expect(isInstant(2432000.5)).toBe(false);
    expect(isInstant(-1)).toBe(false);
    expect(isInstant(Number.NaN)).toBe(false);
  });
});
