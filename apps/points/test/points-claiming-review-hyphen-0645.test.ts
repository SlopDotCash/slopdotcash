// spec/points/census.md, "Every retained item has a deterministic, fail-closed selection decision with all its reasons"
import { describe, expect, it } from "vitest";
import { hasClaimLine } from "../src/kernels/scoring/selection.ts";

describe("review claims set off by a hyphen", () => {
  it("reads claiming-review like claiming review", () => {
    expect(hasClaimLine("claiming review: alice", true)).toBe(true);
    expect(hasClaimLine("claiming-review: alice", true)).toBe(true);
    expect(hasClaimLine("claiming - review: alice", true)).toBe(true);
  });

  it("keeps glued or malformed forms unclaimed", () => {
    expect(hasClaimLine("claimingreview: alice", true)).toBe(false);
    expect(hasClaimLine("claiming--review: alice", true)).toBe(false);
    expect(hasClaimLine("claiming-reviewing: alice", true)).toBe(false);
    expect(hasClaimLine("claiming-review: alice", false)).toBe(false);
  });
});
