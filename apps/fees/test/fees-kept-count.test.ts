// spec/fees/feeReport.md, "Only an administrator reads the fee report, and it never contains a signed transaction or secret"
import { describe, expect, it } from "vitest";
import { keptCount } from "../src/programs/feeTailBounds.ts";

describe("keptCount", () => {
  it("keeps the smaller whole count", () => {
    expect(keptCount(3, 10)).toBe(3);
    expect(keptCount(10, 3)).toBe(3);
    expect(keptCount(0, 10)).toBe(0);
  });

  it("never keeps a fractional or NaN count of fee-report rows", () => {
    expect(keptCount(2.9, 10)).toBe(2);
    expect(keptCount(10, 2.9)).toBe(2);
    expect(keptCount(Number.NaN, 10)).toBe(0);
    expect(keptCount(10, Number.NaN)).toBe(0);
    expect(keptCount(-3, 10)).toBe(0);
  });
});
