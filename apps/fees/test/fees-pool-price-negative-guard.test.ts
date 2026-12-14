// spec/fees/submissionFeeRate.md, "One reading per UTC hour; a new SLOP rate needs enough readings and takes effect at the next hour"
import { describe, expect, it } from "vitest";
import { slopPerStableScaled } from "../src/kernels/poolPrice.ts";

describe("pool price reading", () => {
  it("reads a negative square-root price as no price instead of its square", () => {
    expect(slopPerStableScaled(-(2n ** 96n))).toBe(0n);
    expect(slopPerStableScaled(0n)).toBe(0n);
    expect(slopPerStableScaled(2n ** 96n)).toBe(1_000_000n);
  });
});
