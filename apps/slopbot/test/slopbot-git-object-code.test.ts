import { describe, expect, it } from "vitest";
import { isControl, isLowerHex } from "../src/value/proofs/gitObject.ts";

describe("git object character codes", () => {
  it('accepts only whole character codes (spec/slopbot/valueEvidence.md, "Absence is proved only by a hash-verified tree, never by a 404")', () => {
    expect(isLowerHex(48.5)).toBe(false);
    expect(isLowerHex(97.5)).toBe(false);
    expect(isLowerHex(Number.NaN)).toBe(false);
    expect(isLowerHex(48)).toBe(true);
    expect(isLowerHex(102)).toBe(true);
    expect(isControl(31.5)).toBe(false);
    expect(isControl(-0.5)).toBe(false);
    expect(isControl(-1)).toBe(false);
    expect(isControl(31)).toBe(true);
    expect(isControl(127)).toBe(true);
  });
});
