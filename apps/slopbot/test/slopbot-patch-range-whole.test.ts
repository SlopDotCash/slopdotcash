// spec/slopbot/valueEvidence.md, "Line counts come from the exact patch or from hash-verified file text, and must sum to the commit's totals"
import { describe, expect, it } from "vitest";
import { addedPatch, decimal, rangeOf } from "../src/value/proofs/patch.ts";

describe("patch range counts", () => {
  it("names no lines for an empty or impossible count", () => {
    expect(rangeOf(0)).toBe("0,0");
    expect(rangeOf(-2)).toBe("0,0");
    expect(rangeOf(Number.NaN)).toBe("0,0");
    expect(decimal(Number.POSITIVE_INFINITY)).toBe("0");
  });
  it("keeps whole counts and truncates a fractional count", () => {
    expect(rangeOf(1)).toBe("1");
    expect(rangeOf(3)).toBe("1,3");
    expect(rangeOf(2.9)).toBe("1,2");
    expect(decimal(12)).toBe("12");
    expect(addedPatch("one\n")).toBe("@@ -0,0 +1 @@\n+one\n");
  });
});
