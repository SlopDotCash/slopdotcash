// spec/slopbot/valueEvidence.md, "A blob, tree or binary claim counts only when its git object hash matches the bytes read"
import { describe, expect, it } from "vitest";
import { jsonDigest } from "../src/value/proofs/jsonDigest.ts";

describe("json digest nonfinite", () => {
  it("a non-finite number is not null evidence", () => {
    expect(() => jsonDigest(Number.NaN)).toThrow(TypeError);
    expect(() => jsonDigest({ amount: Number.POSITIVE_INFINITY })).toThrow(TypeError);
    expect(() => jsonDigest([Number.NEGATIVE_INFINITY])).toThrow(TypeError);
  });
  it("finite evidence still digests distinctly", () => {
    expect(jsonDigest(null)).not.toBe(jsonDigest(0));
    expect(jsonDigest({ amount: 1.5 })).toBe(jsonDigest({ amount: 1.5 }));
  });
});
