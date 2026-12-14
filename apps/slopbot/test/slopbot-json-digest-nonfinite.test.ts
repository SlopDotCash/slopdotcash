// spec/slopbot/valueEvidence.md, "Story: Value only evidence that is complete and hash-verified"
import { describe, expect, it } from "vitest";
import { jsonDigest } from "../src/value/proofs/jsonDigest.ts";

describe("slopbot evidence json digest", () => {
  it("a non-finite number is not null evidence", () => {
    expect(() => jsonDigest({ score: Number.NaN })).toThrow(TypeError);
    expect(() => jsonDigest([Number.POSITIVE_INFINITY])).toThrow(TypeError);
    expect(jsonDigest({ score: null })).toMatch(/^[0-9a-f]{64}$/u);
  });
});
