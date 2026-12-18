// spec/slopbot/valueEvidence.md, "A blob, tree or binary claim counts only when its git object hash matches the bytes read"
import { describe, expect, it } from "vitest";
import { jsonDigest } from "../src/value/proofs/jsonDigest.ts";

describe("jsonDigest non-finite numbers", () => {
  it("refuses a non-finite number instead of digesting it as null", () => {
    for (const value of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, { amount: Number.NaN }, [Number.POSITIVE_INFINITY]]) {
      expect(() => jsonDigest(value)).toThrow(TypeError);
    }
    expect(jsonDigest(null)).not.toBe(jsonDigest(0));
    expect(jsonDigest({ amount: 1 })).toBe(jsonDigest({ amount: 1 }));
  });
});
