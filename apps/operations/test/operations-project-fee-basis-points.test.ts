// spec/operations/recordPublication.md, "Every release rebuilds /data/record.json without failing the release and never drops a published receipt"
import { describe, expect, it } from "vitest";
import { aggregateProject } from "../src/release/record/agg.ts";

const citation = 'spec/operations/recordPublication.md, "Every release rebuilds /data/record.json without failing the release and never drops a published receipt"';

const feeOf = (feeBasisPoints: unknown) =>
  aggregateProject({ reward: { feeBasisPoints } }).feeBasisPoints;

describe(`project fee basis points (${citation})`, () => {
  it("publishes a real fee rate", () => {
    expect(feeOf(0)).toBe(0);
    expect(feeOf(200)).toBe(200);
    expect(feeOf(10_000)).toBe(10_000);
  });

  it("does not publish a rate no fee can carry", () => {
    expect(feeOf(-1)).toBeNull();
    expect(feeOf(10_001)).toBeNull();
    expect(feeOf(1.5)).toBeNull();
    expect(feeOf(Number.NaN)).toBeNull();
    expect(feeOf(Number.POSITIVE_INFINITY)).toBeNull();
  });

  it("keeps an absent or non-numeric rate unpublished", () => {
    expect(feeOf(undefined)).toBeNull();
    expect(feeOf("200")).toBeNull();
    expect(feeOf({})).toBeNull();
  });
});
