// spec/fees/conversion.md, "Each evaluation records one outcome from the pinned order of checks"
import { describe, expect, it } from "vitest";
import { wide } from "../src/conversion/units.ts";

describe("wide number bounds", () => {
  it("widens an impossible number as zero instead of throwing", () => {
    expect(wide(1.5)).toBe(0n);
    expect(wide(Number.NaN)).toBe(0n);
    expect(wide(Number.POSITIVE_INFINITY)).toBe(0n);
    expect(wide(9007199254740992)).toBe(0n);
  });
  it("still widens whole numbers in the exact range", () => {
    expect(wide(0)).toBe(0n);
    expect(wide(-5)).toBe(-5n);
    expect(wide(9007199254740991)).toBe(9007199254740991n);
  });
});
