// spec/settlement/prizePots.md, "Story: Create a prize pot"
import { describe, expect, it } from "vitest";
import { wholePrizeTokens } from "../src/kernels/prizeTokens.ts";

describe("wholePrizeTokens", () => {
  it("refuses a non-finite, fractional or out-of-range decimals count and a negative count", () => {
    expect(wholePrizeTokens(2n, 6)).toBe(2_000_000n);
    expect(wholePrizeTokens(0n, 0)).toBe(0n);
    expect(() => wholePrizeTokens(1n, Number.NaN)).toThrow(RangeError);
    expect(() => wholePrizeTokens(1n, Number.POSITIVE_INFINITY)).toThrow(RangeError);
    expect(() => wholePrizeTokens(1n, 1.5)).toThrow(RangeError);
    expect(() => wholePrizeTokens(1n, -1)).toThrow(RangeError);
    expect(() => wholePrizeTokens(1n, 37)).toThrow(RangeError);
    expect(() => wholePrizeTokens(-1n, 6)).toThrow(RangeError);
  });
});
