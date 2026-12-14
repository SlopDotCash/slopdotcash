// spec/slopbot/valueEvidence.md, "Line counts come from the exact patch or from hash-verified file text, and must sum to the commit's totals"
import { describe, expect, it } from "vitest";
import { myersCounts, unresolved } from "../src/value/proofs/counts.ts";

describe("myersCounts unresolved result", () => {
  it("hands out a fresh object that cannot poison later results", () => {
    const first = myersCounts("a\n".repeat(100000), "b\n".repeat(100000));
    expect(first).toEqual({ complete: false, additions: 0, deletions: 0 });
    first.complete = true;
    first.additions = 999;
    const second = myersCounts("a\n".repeat(100000), "b\n".repeat(100000));
    expect(second).toEqual({ complete: false, additions: 0, deletions: 0 });
    expect(second).not.toBe(first);
    expect(Object.isFrozen(unresolved)).toBe(true);
  });
});
