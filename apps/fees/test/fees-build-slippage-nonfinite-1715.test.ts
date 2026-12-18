// spec/fees/conversion.md, "Each evaluation records one outcome from the pinned order of checks"
import { describe, expect, it } from "vitest";
import { buildSlippage } from "../src/kyber/swap.ts";

describe("buildSlippage", () => {
  it("halves a finite slippage with a floor of one basis point", () => {
    expect(buildSlippage(100)).toBe(50);
    expect(buildSlippage(3)).toBe(1);
    expect(buildSlippage(0)).toBe(1);
    expect(buildSlippage(-40)).toBe(1);
  });

  it("builds at the minimum for a non-finite slippage instead of returning NaN or Infinity", () => {
    expect(buildSlippage(Number.NaN)).toBe(1);
    expect(buildSlippage(Number.POSITIVE_INFINITY)).toBe(1);
    expect(buildSlippage(Number.NEGATIVE_INFINITY)).toBe(1);
  });
});
