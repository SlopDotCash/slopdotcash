// spec/slopbot/valueEvidence.md, "Line counts come from the exact patch or from hash-verified file text, and must sum to the commit's totals"
import { describe, expect, it } from "vitest";
import { filled } from "../src/value/proofs/counts.ts";

describe("filled", () => {
  it("fills exactly the requested size", () => {
    expect(filled(3, -1)).toEqual([-1, -1, -1]);
    expect(filled(0, -1)).toEqual([]);
  });

  it("does not loop or overfill on an unmeasurable size", () => {
    expect(filled(Infinity, -1)).toEqual([]);
    expect(filled(NaN, -1)).toEqual([]);
    expect(filled(2.5, -1)).toEqual([]);
    expect(filled(-2, -1)).toEqual([]);
  });
});
