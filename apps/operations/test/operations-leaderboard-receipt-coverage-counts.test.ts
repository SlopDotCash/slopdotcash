// spec/operations/recordPublication.md, "Every release rebuilds /data/record.json without failing the release and never drops a published receipt"
import { describe, expect, it } from "vitest";
import { aggregateLeaderboard } from "../src/release/record/agg.ts";

const citation = 'spec/operations/recordPublication.md, "Every release rebuilds /data/record.json without failing the release and never drops a published receipt"';

const coverageOf = (validSourceCount: unknown, eligibleSourceCount: unknown) =>
  aggregateLeaderboard({ attributionCoverage: { validSourceCount, eligibleSourceCount } }).receiptCoverage;

describe(`leaderboard receipt coverage counts (${citation})`, () => {
  it("publishes a coverage no source count contradicts", () => {
    expect(coverageOf(0, 10)).toEqual({ valid: 0, eligible: 10 });
    expect(coverageOf(7, 10)).toEqual({ valid: 7, eligible: 10 });
    expect(coverageOf(10, 10)).toEqual({ valid: 10, eligible: 10 });
  });

  it("does not publish coverage counts no sources can hold", () => {
    expect(coverageOf(-1, 10)).toBeNull();
    expect(coverageOf(11, 10)).toBeNull();
    expect(coverageOf(1.5, 10)).toBeNull();
    expect(coverageOf(5, 10.5)).toBeNull();
    expect(coverageOf(5, Number.POSITIVE_INFINITY)).toBeNull();
  });

  it("keeps absent coverage unpublished", () => {
    expect(coverageOf(undefined, undefined)).toBeNull();
    expect(coverageOf("7", "10")).toBeNull();
    expect(coverageOf(0, 0)).toBeNull();
  });

  it("does not default a malformed count to a measured zero", () => {
    expect(coverageOf(undefined, 10)).toBeNull();
    expect(coverageOf("7", 10)).toBeNull();
    expect(coverageOf(null, 10)).toBeNull();
    expect(coverageOf(Number.POSITIVE_INFINITY, 10)).toBeNull();
    expect(coverageOf(7, "10")).toBeNull();
    expect(coverageOf(0, 10)).toEqual({ valid: 0, eligible: 10 });
    expect(coverageOf(Number.MAX_SAFE_INTEGER, Number.MAX_SAFE_INTEGER)).toEqual({
      valid: Number.MAX_SAFE_INTEGER,
      eligible: Number.MAX_SAFE_INTEGER,
    });
    expect(coverageOf(1, Number.MAX_SAFE_INTEGER + 1)).toBeNull();
  });
});
