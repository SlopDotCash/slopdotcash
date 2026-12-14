// spec/fees/submissionFeeRate.md, "One reading per UTC hour; a new SLOP rate needs enough readings and takes effect at the next hour"
import { describe, expect, it } from "vitest";
import { feeShareBps, harmonicRate, slopPriceOf } from "../src/kernels/slopRate.ts";

describe("SLOP rate kernels", () => {
  it("reads a non-positive rate input as no rate instead of a negative price or a throw", () => {
    expect(slopPriceOf(0n)).toBe(0n);
    expect(slopPriceOf(-5n)).toBe(0n);
    expect(harmonicRate(2n, 0n)).toBe(0n);
    expect(harmonicRate(-2n, 4n)).toBe(0n);
    expect(feeShareBps(100n, 10n, 0n)).toBe(0n);
    expect(feeShareBps(-100n, 10n, 10n)).toBe(0n);
    expect(slopPriceOf(1_000_000_000_000_000_000n)).toBe(1_000_000_000_000_000_000n);
    expect(feeShareBps(100n, 10n, 10n)).toBe(100n);
  });
});
