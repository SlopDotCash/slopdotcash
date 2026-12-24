// spec/points/census.md, "Every retained item has a deterministic, fail-closed selection decision with all its reasons"
import { describe, expect, it } from "vitest";
import { hasClaimLine } from "../src/kernels/scoring/selection.ts";

describe("emphasized claim lines", () => {
  it("reads a claim wrapped in bold or single emphasis alike", () => {
    expect(hasClaimLine("**claiming: alice**", false)).toBe(true);
    expect(hasClaimLine("*claiming: alice*", false)).toBe(true);
    expect(hasClaimLine("_claiming: alice_", false)).toBe(true);
    expect(hasClaimLine("_claiming review: alice_", true)).toBe(true);
  });

  it("keeps unmatched or non-claim emphasis unclaimed", () => {
    expect(hasClaimLine("*claiming: alice", false)).toBe(false);
    expect(hasClaimLine("*not claiming: alice*", false)).toBe(false);
    expect(hasClaimLine("claiming:", false)).toBe(false);
  });
});
