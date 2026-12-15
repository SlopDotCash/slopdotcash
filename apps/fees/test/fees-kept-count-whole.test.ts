// spec/fees/feeReport.md, "Only an administrator reads the fee report, and it never contains a signed transaction or secret"
import { describe, expect, it } from "vitest";
import { keptCount } from "../src/programs/feeTailBounds.ts";

describe("kept count", () => {
  it("keeps nothing for a fractional or impossible count", () => {
    expect(keptCount(1.5, 2)).toBe(0);
    expect(keptCount(2, Number.NaN)).toBe(0);
    expect(keptCount(-1, 2)).toBe(0);
    expect(keptCount(2, -1)).toBe(0);
  });
  it("still keeps the smaller whole count", () => {
    expect(keptCount(1, 2)).toBe(1);
    expect(keptCount(3, 2)).toBe(2);
    expect(keptCount(0, 2)).toBe(0);
  });
});
