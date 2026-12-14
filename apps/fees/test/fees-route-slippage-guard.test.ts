// spec/fees/conversion.md, "Each evaluation records one outcome from the pinned order of checks"
import { describe, expect, it } from "vitest";
import { routeAmountsMatch } from "../src/kernels/jupiterPolicy.ts";

const match = (slippage: number) => routeAmountsMatch(100n, 1000n, slippage, 0, 0, 100n, 1000n, slippage, 900n);

describe("routeAmountsMatch slippage", () => {
  it("matches a whole-number slippage inside its bound", () => {
    expect(match(100)).toBe(true);
    expect(match(-1)).toBe(false);
    expect(match(10001)).toBe(false);
  });

  it("does not throw on a fractional or non-finite slippage", () => {
    expect(match(0.5)).toBe(false);
    expect(match(Number.NaN)).toBe(false);
  });
});
