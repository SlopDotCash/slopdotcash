// spec/points/census.md, "Every retained item has a deterministic, fail-closed selection decision with all its reasons"
import { describe, expect, it } from "vitest";
import { hasClaimLine } from "../src/kernels/scoring/selection.ts";

describe("indented code claims", () => {
  it("does not read a claim from an indented code block", () => {
    expect(hasClaimLine("\tclaiming: alice", false)).toBe(false);
    expect(hasClaimLine("    claiming: alice", false)).toBe(false);
    expect(hasClaimLine(" \tclaiming: alice", false)).toBe(false);
    expect(hasClaimLine("  \tclaiming: alice", false)).toBe(false);
    expect(hasClaimLine("   \tclaiming review: alice", true)).toBe(false);
  });

  it("still reads a claim indented by fewer than four columns", () => {
    expect(hasClaimLine("   claiming: alice", false)).toBe(true);
    expect(hasClaimLine("claiming: alice", false)).toBe(true);
  });
});
