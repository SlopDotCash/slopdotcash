// spec/fees/conversion.md, "Each evaluation records one outcome from the pinned order of checks"
import { describe, expect, it } from "vitest";
import { exactNumber, quoteValue, wide } from "../src/conversion/units.ts";

describe("conversion units", () => {
  it("converts safe values exactly", () => {
    expect(exactNumber(5n)).toBe(5);
    expect(quoteValue(5n)).toBe(5);
    expect(wide(5)).toBe(5n);
    expect(wide(-5)).toBe(-5n);
  });

  it("clamps at the safe boundary instead of throwing or going negative", () => {
    expect(wide(Number.NaN)).toBe(0n);
    expect(wide(1.5)).toBe(1n);
    expect(wide(Number.POSITIVE_INFINITY)).toBe(0n);
    expect(quoteValue(-5n)).toBe(0);
    expect(exactNumber(9007199254740993n)).toBe(9007199254740991);
    expect(exactNumber(-5n)).toBe(0);
  });
});
