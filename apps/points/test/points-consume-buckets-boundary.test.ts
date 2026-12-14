// spec/points/penalties.md, "Standing is the month's accepted-work credits minus active debits, never below zero, whatever the order"
import { describe, expect, it } from "vitest";
import { consumeBuckets } from "../src/client/snapshot/kernels/buckets.ts";

describe("consumeBuckets", () => {
  it("applies requests against their bucket", () => {
    expect(consumeBuckets([10n, 5n], [{ bucket: 0, amount: 3n }])).toEqual({ remaining: [7n, 5n], applied: [3n] });
  });

  it("never creates credit at the boundary", () => {
    expect(consumeBuckets([10n], [{ bucket: 0, amount: -4n }])).toEqual({ remaining: [10n], applied: [0n] });
    expect(consumeBuckets([10n], [{ bucket: 1, amount: 3n }])).toEqual({ remaining: [10n], applied: [0n] });
    expect(consumeBuckets([10n], [{ bucket: 0.5, amount: 3n }])).toEqual({ remaining: [10n], applied: [0n] });
    expect(consumeBuckets([-10n], [{ bucket: 0, amount: 3n }])).toEqual({ remaining: [0n], applied: [0n] });
  });
});
