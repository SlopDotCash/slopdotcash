// spec/slopbot/valueEvidence.md, "A blob, tree or binary claim counts only when its git object hash matches the bytes read"
import { describe, expect, it } from "vitest";
import { jsonDigest } from "../src/value/proofs/jsonDigest.ts";

describe("jsonDigest", () => {
  it("digests plain JSON values", () => {
    expect(jsonDigest({ lines: 42, blob: null })).toBe(jsonDigest({ lines: 42, blob: null }));
    expect(jsonDigest(null)).not.toBe(jsonDigest(0));
  });

  it("refuses non-finite numbers instead of digesting them as null", () => {
    expect(() => jsonDigest(Number.NaN)).toThrow(TypeError);
    expect(() => jsonDigest(Number.POSITIVE_INFINITY)).toThrow(TypeError);
    expect(() => jsonDigest({ lines: Number.NEGATIVE_INFINITY })).toThrow(TypeError);
    expect(() => jsonDigest([Number.NaN])).toThrow(TypeError);
  });
});
