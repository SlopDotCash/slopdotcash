// spec/points/penalties.md, "Standing is the month's accepted-work credits minus active debits, never below zero, whatever the order"
import { describe, expect, it } from "vitest";
import { sumBuckets } from "../src/client/snapshot/kernels/buckets.ts";

describe("sumBuckets count", () => {
  it("totals each counted bucket", () => {
    expect(sumBuckets(2, [{ bucket: 0, amount: 5n }, { bucket: 1, amount: 7n }])).toEqual([5n, 7n]);
    expect(sumBuckets(0, [])).toEqual([]);
  });

  it("returns no buckets for an unmeasurable count", () => {
    expect(sumBuckets(2.5, [])).toEqual([]);
    expect(sumBuckets(-1, [])).toEqual([]);
    expect(sumBuckets(Number.NaN, [])).toEqual([]);
    expect(sumBuckets(Number.POSITIVE_INFINITY, [])).toEqual([]);
  });

  it("skips a bucket index that is not a whole in-range index", () => {
    expect(sumBuckets(2, [{ bucket: 1.5, amount: 5n }, { bucket: 1, amount: 7n }])).toEqual([0n, 7n]);
    expect(
      sumBuckets(2, [
        { bucket: -1, amount: 5n },
        { bucket: 2, amount: 5n },
        { bucket: Number.NaN, amount: 5n },
      ]),
    ).toEqual([0n, 0n]);
  });
});
