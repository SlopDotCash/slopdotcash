// spec/fees/conversion.md, "Each evaluation records one outcome from the pinned order of checks"
import { describe, expect, it } from "vitest";
import { minimumOutput, priceImpactCeiling, rescaleInput, roundedDivision } from "../src/kernels/arithmetic.ts";

describe("fees arithmetic", () => {
  it("keeps the stated division and slippage arithmetic", () => {
    expect(roundedDivision(10n, 3n, true)).toBe(4n);
    expect(minimumOutput(1000n, 100n)).toBe(990n);
    expect(priceImpactCeiling(1000n, 900n)).toBe(1000n);
  });

  it("does not throw or go negative at the boundary", () => {
    expect(roundedDivision(10n, 0n, true)).toBe(0n);
    expect(roundedDivision(-10n, 3n, false)).toBe(0n);
    expect(minimumOutput(1000n, 20000n)).toBe(0n);
    expect(minimumOutput(1000n, -100n)).toBe(1000n);
    expect(rescaleInput(100n, 50n, 0n)).toBe(0n);
    expect(priceImpactCeiling(-100n, -200n)).toBe(0n);
    expect(priceImpactCeiling(100n, -50n)).toBe(10000n);
  });
});
