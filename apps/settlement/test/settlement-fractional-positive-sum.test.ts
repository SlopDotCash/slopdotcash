import { describe, expect, it } from "vitest";
import { positiveSum } from "../src/monthlyCommitment/execution.ts";
describe("fractional positive sum", () => {
  it("a fractional count sums the whole prefix without throwing", () => {
    expect(positiveSum([5n, -2n, 7n], 2.5)).toBe(5n);
    expect(positiveSum([5n, -2n, 7n], 3)).toBe(12n);
    expect(positiveSum([5n], Number.NaN)).toBe(0n);
  });
});
