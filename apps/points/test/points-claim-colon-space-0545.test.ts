// spec/points/census.md, "Every retained item has a deterministic, fail-closed selection decision with all its reasons"
import { describe, expect, it } from "vitest";
import { hasClaimLine } from "../src/kernels/scoring/selection.ts";

describe("claim lines with a space before the colon", () => {
  it("reads a claim whose colon is set off by a space", () => {
    expect(hasClaimLine("claiming : alice", false)).toBe(true);
    expect(hasClaimLine("claiming review : alice", true)).toBe(true);
    expect(hasClaimLine("claiming: alice", false)).toBe(true);
  });

  it("keeps other shapes unclaimed", () => {
    expect(hasClaimLine("claiming alice: bob", false)).toBe(false);
    expect(hasClaimLine("claiming :", false)).toBe(false);
    expect(hasClaimLine("claiming review alice: bob", true)).toBe(false);
  });
});
