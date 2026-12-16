import { describe, expect, it } from "vitest";
import { consumeBuckets, sumBuckets } from "../src/client/snapshot/kernels/buckets.ts";
describe("bucket request", () => {
  it("a request outside the buckets applies nothing", () => {
    expect(consumeBuckets([10n], [{ bucket: 1, amount: 5n }, { bucket: 0, amount: -5n }, { bucket: 0.5, amount: 5n }]))
      .toEqual({ remaining: [10n], applied: [0n, 0n, 0n] });
    expect(sumBuckets(1, [{ bucket: 1, amount: 5n }, { bucket: 0, amount: -5n }])).toEqual([0n]);
  });
  it("a request inside its bucket still applies", () => {
    expect(consumeBuckets([10n], [{ bucket: 0, amount: 4n }])).toEqual({ remaining: [6n], applied: [4n] });
    expect(sumBuckets(1, [{ bucket: 0, amount: 4n }])).toEqual([4n]);
  });
});
