// spec/fees/conversion.md, "Native gas is reserved before signing and committed atomically with the signed row"
import { describe, expect, it } from "vitest";
import { buildSlippage } from "../src/kyber/swap.ts";

describe("buildSlippage", () => {
  it("halves a finite slippage with a floor of one", () => {
    expect(buildSlippage(101)).toBe(50);
    expect(buildSlippage(1)).toBe(1);
    expect(buildSlippage(0)).toBe(1);
    expect(buildSlippage(-40)).toBe(1);
  });

  it("does not pass a non-finite slippage through to the route request", () => {
    expect(buildSlippage(Number.NaN)).toBe(1);
    expect(buildSlippage(Number.POSITIVE_INFINITY)).toBe(1);
    expect(buildSlippage(Number.NEGATIVE_INFINITY)).toBe(1);
  });
});
