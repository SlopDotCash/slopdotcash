// spec/points/census.md, "Every retained item has a deterministic, fail-closed selection decision with all its reasons"
import { describe, expect, it } from "vitest";
import { hasClaimLine } from "../src/kernels/scoring/selection.ts";

describe("claim lines written as headings", () => {
  it("reads a claim behind an ATX heading marker", () => {
    expect(hasClaimLine("# claiming: alice", false)).toBe(true);
    expect(hasClaimLine("### claiming review: alice", true)).toBe(true);
    expect(hasClaimLine("###### claiming: alice", false)).toBe(true);
    expect(hasClaimLine("claiming: alice", false)).toBe(true);
  });

  it("keeps non-headings and non-claims unclaimed", () => {
    expect(hasClaimLine("#claiming: alice", false)).toBe(false);
    expect(hasClaimLine("####### claiming: alice", false)).toBe(false);
    expect(hasClaimLine("## not claiming: alice", false)).toBe(false);
    expect(hasClaimLine("# claiming:", false)).toBe(false);
  });
});
