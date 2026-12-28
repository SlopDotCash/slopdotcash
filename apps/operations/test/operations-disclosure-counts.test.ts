// spec/operations/recordPublication.md, "Every release rebuilds /data/record.json without failing the release and never drops a published receipt"
import { describe, expect, it } from "vitest";
import { aggregateDisclosure } from "../src/release/record/agg.ts";

const citation = 'spec/operations/recordPublication.md, "Every release rebuilds /data/record.json without failing the release and never drops a published receipt"';

const countsOf = (value: unknown) => {
  const d = aggregateDisclosure({
    totals: {
      observedTransfers: value,
      rows: value,
      unmatchedObservedTransfers: value,
      byState: {
        "paid-direct": { rows: value },
        unclaimed: { rows: value },
        "held-below-minimum": { rows: value },
      },
    },
  });
  return [d.transfers, d.rows, d.paidRows, d.unclaimedRows, d.heldRows, d.unmatched];
};

describe(`disclosure counts (${citation})`, () => {
  it("publishes counts a disclosure can hold", () => {
    expect(countsOf(0)).toEqual([0, 0, 0, 0, 0, 0]);
    expect(countsOf(7)).toEqual([7, 7, 7, 7, 7, 7]);
  });

  it("does not publish counts no disclosure can hold", () => {
    expect(countsOf(-1)).toEqual([0, 0, 0, 0, 0, 0]);
    expect(countsOf(1.5)).toEqual([0, 0, 0, 0, 0, 0]);
    expect(countsOf(Number.POSITIVE_INFINITY)).toEqual([0, 0, 0, 0, 0, 0]);
    expect(countsOf(Number.NaN)).toEqual([0, 0, 0, 0, 0, 0]);
  });

  it("keeps absent counts at zero", () => {
    expect(countsOf(undefined)).toEqual([0, 0, 0, 0, 0, 0]);
    expect(countsOf("7")).toEqual([0, 0, 0, 0, 0, 0]);
  });
});
