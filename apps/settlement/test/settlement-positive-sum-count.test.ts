import { describe, expect, it } from "vitest";
import { positiveSum } from "../src/monthlyCommitment/execution.ts";

describe("positiveSum", () => {
  it('sums a long list and refuses an unmeasurable count without exhausting the stack (spec/settlement/monthly.md, "Obligations follow the frozen shares exactly, excluding only banned accounts")', () => {
    expect(positiveSum([1n, -2n, 3n], 3)).toBe(4n);
    expect(positiveSum([1n, 2n], Number.NaN)).toBe(0n);
    expect(positiveSum([1n, 2n], Number.POSITIVE_INFINITY)).toBe(0n);
    expect(positiveSum([1n, 2n], -1)).toBe(0n);
    expect(positiveSum([1n, 2n], 1.5)).toBe(0n);
    expect(positiveSum(Array.from({ length: 200_000 }, () => 1n), 200_000)).toBe(200_000n);
  });
});
