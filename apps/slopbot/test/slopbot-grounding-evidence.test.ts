// spec/slopbot/closure.md, "Grounding and the duplicate relation are checked by the service, never taken from the model"
import { describe, expect, it } from "vitest";
import { evidenceFound } from "../src/review/grounding.ts";

describe("evidenceFound", () => {
  it("every evidence quote is substantive and present, not only one of them", () => {
    const item = "the report names a substantive quote and the letter x";
    expect(evidenceFound(["a substantive quote"], item)).toBe(true);
    expect(evidenceFound(["a substantive quote", "the letter x"], item)).toBe(true);
    expect(evidenceFound(["a substantive quote", ""], item)).toBe(false);
    expect(evidenceFound(["a substantive quote", "x"], item)).toBe(false);
    expect(evidenceFound(["a substantive quote", "   "], item)).toBe(false);
    expect(evidenceFound([], item)).toBe(false);
    expect(evidenceFound(["a quote that is absent"], item)).toBe(false);
  });
});
