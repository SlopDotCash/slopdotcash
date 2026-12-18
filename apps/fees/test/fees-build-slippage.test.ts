// spec/fees/conversion.md, "Each evaluation records one outcome from the pinned order of checks"
import { describe, expect, it } from "vitest";
import { buildSlippage } from "../src/kyber/swap.ts";

describe("buildSlippage", () => {
  it("keeps half the quoted slippage, at least one basis point", () => {
    expect(buildSlippage(0)).toBe(1);
    expect(buildSlippage(1)).toBe(1);
    expect(buildSlippage(100)).toBe(50);
    expect(buildSlippage(10_000)).toBe(5_000);
  });

  it("never hands the route builder a non-finite or over-range tolerance", () => {
    expect(buildSlippage(Number.NaN)).toBe(1);
    expect(buildSlippage(Number.POSITIVE_INFINITY)).toBe(1);
    expect(buildSlippage(Number.NEGATIVE_INFINITY)).toBe(1);
    expect(buildSlippage(-100)).toBe(1);
    expect(buildSlippage(20_000)).toBe(5_000);
  });
});
