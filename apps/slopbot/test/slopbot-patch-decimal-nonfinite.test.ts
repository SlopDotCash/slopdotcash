// spec/slopbot/valueEvidence.md, "Line counts come from the exact patch or from hash-verified file text, and must sum to the commit's totals"
import { describe, expect, it } from "vitest";
import { addedPatch, decimal, rangeOf } from "../src/value/proofs/patch.ts";

describe("patch line counts", () => {
  it("writes a count and its hunk range in decimal", () => {
    expect(decimal(0)).toBe("0");
    expect(decimal(202612)).toBe("202612");
    expect(rangeOf(1)).toBe("1");
    expect(rangeOf(3)).toBe("1,3");
    expect(addedPatch("one\ntwo\n")).toContain("@@ -0,0 +1,2 @@");
  });

  it("reads a non-finite, negative or fractional count as no lines", () => {
    expect(decimal(Number.NaN)).toBe("0");
    expect(decimal(Number.POSITIVE_INFINITY)).toBe("0");
    expect(decimal(-1)).toBe("0");
    expect(decimal(1.5)).toBe("0");
    expect(rangeOf(0)).toBe("0,0");
    expect(rangeOf(Number.NaN)).toBe("0,0");
  });
});
