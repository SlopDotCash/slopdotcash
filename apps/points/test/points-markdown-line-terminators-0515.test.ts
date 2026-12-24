// spec/points/census.md, "Every retained item has a deterministic, fail-closed selection decision with all its reasons"
import { describe, expect, it } from "vitest";
import { hasClaimLine } from "../src/kernels/scoring/selection.ts";

describe("claim lines after other line terminators", () => {
  it("splits lines on carriage returns and unicode line separators too", () => {
    expect(hasClaimLine("intro\nclaiming: alice", false)).toBe(true);
    expect(hasClaimLine("intro\r\nclaiming: alice", false)).toBe(true);
    expect(hasClaimLine("intro\rclaiming: alice\r", false)).toBe(true);
    expect(hasClaimLine("intro\u2028claiming: alice", false)).toBe(true);
    expect(hasClaimLine("intro\u2029claiming review: alice", true)).toBe(true);
  });

  it("still keeps fenced and quoted claims from counting", () => {
    expect(hasClaimLine("```\rclaiming: alice\r```", false)).toBe(false);
    expect(hasClaimLine("> claiming: alice", false)).toBe(false);
    expect(hasClaimLine("intro\rnot claiming: alice", false)).toBe(false);
  });
});
