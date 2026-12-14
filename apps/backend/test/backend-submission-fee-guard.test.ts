// spec/backend/submissionFeeTerms.md, "The submission fee terms are published constants that change only by a reviewed change"
import { describe, expect, it } from "vitest";
import { rateMicros, significantUnit, slopFeeUnits, twoSignificant } from "../src/client/submissionFeeKernels.ts";

describe("submission fee kernels", () => {
  it("reads a non-positive fee input as no fee instead of a negative amount or a throw", () => {
    expect(significantUnit(0n)).toBe(1n);
    expect(significantUnit(-123n)).toBe(1n);
    expect(twoSignificant(0n)).toBe(0n);
    expect(twoSignificant(-123n)).toBe(0n);
    expect(rateMicros(0n)).toBe(0n);
    expect(slopFeeUnits(100n, 100n, 100n, -100n)).toBe(0n);
    expect(rateMicros(-2_000_000_000_000n)).toBe(0n);
    expect(slopFeeUnits(100n, 100n, 100n, 0n)).toBe(0n);
    expect(slopFeeUnits(-100n, 100n, 100n, 100n)).toBe(0n);
    expect(significantUnit(12_345n)).toBe(1_000n);
    expect(twoSignificant(12_345n)).toBe(12_000n);
    expect(rateMicros(1_500_000_000_000n)).toBe(2n);
    expect(slopFeeUnits(100n, 1_000_000_000_000_000_000n, 10_000n, 100n)).toBeGreaterThan(0n);
  });
});
