// spec/points/census.md, "Every retained item has a deterministic, fail-closed selection decision with all its reasons"
import { describe, expect, it } from "vitest";
import { hasClaimLine } from "../src/kernels/scoring/selection.ts";

describe("claim lines in task lists", () => {
  it("reads a claim behind an unchecked or checked task box", () => {
    expect(hasClaimLine("- [ ] claiming: alice", false)).toBe(true);
    expect(hasClaimLine("- [x] claiming: alice", false)).toBe(true);
    expect(hasClaimLine("* [X] claiming review: alice", true)).toBe(true);
    expect(hasClaimLine("- claiming: alice", false)).toBe(true);
  });

  it("keeps non-claim task items unclaimed", () => {
    expect(hasClaimLine("- [ ] not claiming: alice", false)).toBe(false);
    expect(hasClaimLine("- [] claiming: alice", false)).toBe(false);
    expect(hasClaimLine("- [ ] claiming:", false)).toBe(false);
  });
});
