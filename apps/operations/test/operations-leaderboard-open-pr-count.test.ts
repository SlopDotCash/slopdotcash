// spec/operations/recordPublication.md, "Every release rebuilds /data/record.json without failing the release and never drops a published receipt"
import { describe, expect, it } from "vitest";
import { aggregateLeaderboard } from "../src/release/record/agg.ts";

const citation = 'spec/operations/recordPublication.md, "Every release rebuilds /data/record.json without failing the release and never drops a published receipt"';

const openOf = (openPullRequests: unknown) =>
  aggregateLeaderboard({ source: { counts: { openPullRequests } } }).openPullRequests;

describe(`leaderboard open pull request count (${citation})`, () => {
  it("publishes a real open pull request count", () => {
    expect(openOf(0)).toBe(0);
    expect(openOf(42)).toBe(42);
  });

  it("does not publish a count no queue can hold", () => {
    expect(openOf(-1)).toBeNull();
    expect(openOf(1.5)).toBeNull();
    expect(openOf(Number.NaN)).toBeNull();
    expect(openOf(Number.POSITIVE_INFINITY)).toBeNull();
  });

  it("keeps an absent or non-numeric count unpublished", () => {
    expect(openOf(undefined)).toBeNull();
    expect(openOf("42")).toBeNull();
  });
});
