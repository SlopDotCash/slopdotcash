// spec/points/periods.md, "An instant is a UTC month and day, and a period is the month of occurrence"
import { describe, expect, it } from "vitest";
import { instantAt, isInstant } from "../src/kernels/records/instants.ts";

describe("instant", () => {
  it("accepts only whole instants", () => {
    expect(isInstant(instantAt(2026, 12, 14))).toBe(true);
    expect(isInstant(instantAt(2026, 12, 14) + 0.5)).toBe(false);
    expect(isInstant(Number.NaN)).toBe(false);
    expect(isInstant(Number.POSITIVE_INFINITY)).toBe(false);
    expect(isInstant(-1)).toBe(false);
  });
});
