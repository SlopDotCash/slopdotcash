// spec/slopbot/valueEvidence.md, "A blob, tree or binary claim counts only when its git object hash matches the bytes read"
import { describe, expect, it } from "vitest";
import { jsonDigest } from "../src/value/proofs/jsonDigest.ts";

describe("jsonDigest non-finite numbers", () => {
  it("refuses a nested non-finite number instead of digesting it as null", () => {
    expect(() => jsonDigest({ amount: Number.NaN })).toThrow(TypeError);
    expect(() => jsonDigest([Number.POSITIVE_INFINITY])).toThrow(TypeError);
    expect(() => jsonDigest({ nested: { amount: Number.NEGATIVE_INFINITY } })).toThrow(TypeError);
    expect(() => jsonDigest(Number.NaN)).toThrow(TypeError);
  });

  it("still digests finite numbers and null", () => {
    expect(jsonDigest({ amount: 1.5, missing: null })).toMatch(/^[0-9a-f]{64}$/u);
    expect(jsonDigest({ amount: null })).not.toBe(jsonDigest({ amount: 0 }));
  });
});
