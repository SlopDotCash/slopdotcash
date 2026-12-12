// spec/points/scoringPolicy.md, "A claim line outside code fences selects the work"
import { describe, expect, it } from "vitest";
import { hasClaimLine } from "../src/kernels/scoring/selection.ts";

describe("claim fence indent", () => {
  it("does not open a fence after a tab or non-breaking space indent", () => {
    expect(hasClaimLine("\t```\nclaiming: fix it\n```", false)).toBe(true);
    expect(hasClaimLine("\u00a0```\nclaiming: fix it\n```", false)).toBe(true);
  });

  it("does not open a backtick fence whose info string contains a backtick", () => {
    expect(hasClaimLine("```x`y\nclaiming: fix it\n```", false)).toBe(true);
  });

  it("still hides a claim line inside a real fence", () => {
    expect(hasClaimLine("```\nclaiming: fix it\n```", false)).toBe(false);
    expect(hasClaimLine("   ```\nclaiming: fix it\n   ```", false)).toBe(false);
    expect(hasClaimLine("~~~x`y\nclaiming: fix it\n~~~", false)).toBe(false);
  });
});
