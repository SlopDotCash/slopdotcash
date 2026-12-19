// spec/points/penalties.md, "Standing is the month's accepted-work credits minus active debits, never below zero, whatever the order"
import { describe, expect, it } from "vitest";
import { consumeBuckets, sumBuckets } from "../src/client/snapshot/kernels/buckets.ts";

describe("bucket consumption", () => {
  it("applies a valid request up to the remaining credit", () => {
    expect(consumeBuckets([10n, 5n], [{ bucket: 1, amount: 7n }])).toEqual({ remaining: [10n, 0n], applied: [5n] });
  });

  it("applies nothing for a negative or out-of-range request instead of raising the remaining credit", () => {
    const result = consumeBuckets([10n, 5n], [
      { bucket: 0, amount: -4n },
      { bucket: 2, amount: 3n },
      { bucket: 0.5, amount: 3n },
      { bucket: -1, amount: 3n },
      { bucket: 1, amount: 7n },
    ]);
    expect(result).toEqual({ remaining: [10n, 0n], applied: [0n, 0n, 0n, 0n, 5n] });
  });

  it("sums only entries that name a real bucket instead of throwing", () => {
    expect(
      sumBuckets(2, [
        { bucket: 0, amount: 3n },
        { bucket: 2, amount: 9n },
        { bucket: -1, amount: 9n },
        { bucket: 1, amount: 4n },
      ]),
    ).toEqual([3n, 4n]);
  });
});
