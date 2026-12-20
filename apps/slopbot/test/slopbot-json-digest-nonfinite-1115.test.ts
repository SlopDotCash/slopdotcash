// spec/slopbot/valueEvidence.md, "A blob, tree or binary claim counts only when its git object hash matches the bytes read"
import { describe, expect, it } from "vitest";
import { jsonDigest } from "../src/value/proofs/jsonDigest.ts";

describe("evidence json digest", () => {
  it("refuses non-finite numbers instead of digesting them as null", () => {
    expect(() => jsonDigest(Number.NaN)).toThrow(TypeError);
    expect(() => jsonDigest(Number.POSITIVE_INFINITY)).toThrow(TypeError);
    expect(() => jsonDigest({ amount: Number.NEGATIVE_INFINITY })).toThrow(TypeError);
    expect(() => jsonDigest([Number.NaN])).toThrow(TypeError);
  });

  it("still digests finite JSON distinctly from null", () => {
    expect(jsonDigest({ amount: 1 })).toBe(jsonDigest({ amount: 1 }));
    expect(jsonDigest({ amount: 1 })).not.toBe(jsonDigest({ amount: null }));
  });
});
