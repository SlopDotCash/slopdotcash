// spec/slopbot/valueEvidence.md, "Story: Value only evidence that is complete and hash-verified"
import { describe, expect, it } from "vitest";
import { asciiLower, commentEnd, isTrimSpace, startsAt } from "../src/value/evidence/policy.ts";

describe("policy text positions", () => {
  it("matches no policy text at an index naming no position", () => {
    expect(startsAt("abc", "a", Number.NaN)).toBe(false);
    expect(startsAt("abc", "a", 0.5)).toBe(false);
    expect(startsAt("abc", "a", Number.POSITIVE_INFINITY)).toBe(false);
    expect(startsAt("abc", "b", 1)).toBe(true);
    expect(commentEnd("a-->b", Number.NaN)).toBe(5);
    expect(commentEnd("a-->b", 0)).toBe(4);
    expect(asciiLower(65.5)).toBe(65.5);
    expect(asciiLower(65)).toBe(97);
    expect(isTrimSpace(8192.5)).toBe(false);
    expect(isTrimSpace(8192)).toBe(true);
  });
});
