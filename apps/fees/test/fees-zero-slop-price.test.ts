import { describe, expect, it } from "vitest";
import { slopPriceOf } from "../src/kernels/slopRate.ts";
describe("zero slop price", () => {
  it("a zero scaled price names no price instead of throwing", () => {
    expect(slopPriceOf(0n)).toBe(0n);
    expect(slopPriceOf(-5n)).toBe(0n);
    expect(slopPriceOf(1000000000000000000000000000000000000n)).toBe(1n);
  });
});
