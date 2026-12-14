// spec/fees/feeReport.md, "Only an administrator reads the fee report, and it never contains a signed transaction or secret"
import { describe, expect, it } from "vitest";
import { keptCount } from "../src/programs/feeTailBounds.ts";

describe("keptCount", () => {
  it("keeps the smaller of the available rows and the limit", () => {
    expect(keptCount(3, 100)).toBe(3);
    expect(keptCount(250, 100)).toBe(100);
    expect(keptCount(0, 10)).toBe(0);
  });

  it("reads a non-finite, negative or fractional count as a whole count in range", () => {
    expect(keptCount(Number.NaN, 5)).toBe(0);
    expect(keptCount(5, Number.NaN)).toBe(0);
    expect(keptCount(-3, 5)).toBe(0);
    expect(keptCount(5.5, 3.5)).toBe(3);
    expect(keptCount(Number.POSITIVE_INFINITY, 5)).toBe(5);
  });
});
