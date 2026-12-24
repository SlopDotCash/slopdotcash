// spec/points/census.md, "Every retained item has a deterministic, fail-closed selection decision with all its reasons"
import { describe, expect, it } from "vitest";
import { hasClaimLine } from "../src/kernels/scoring/selection.ts";

describe("claim lines in nested lists", () => {
  it("reads a claim behind nested list markers", () => {
    expect(hasClaimLine("- - claiming: alice", false)).toBe(true);
    expect(hasClaimLine("1. - claiming review: alice", true)).toBe(true);
    expect(hasClaimLine("- claiming: alice", false)).toBe(true);
  });

  it("keeps non-claim nested items unclaimed", () => {
    expect(hasClaimLine("- - not claiming: alice", false)).toBe(false);
    expect(hasClaimLine("- -claiming: alice", false)).toBe(false);
    expect(hasClaimLine("- - claiming:", false)).toBe(false);
  });
});
