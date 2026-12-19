// spec/slopbot/closure.md, "Grounding and the duplicate relation are checked by the service, never taken from the model"
import { describe, expect, it } from "vitest";
import { evidenceFound } from "../src/review/grounding.ts";

describe("evidenceFound", () => {
  const item = "the real quoted evidence here";

  it("accepts substantive quotes that appear in the item", () => {
    expect(evidenceFound(["the real quoted evidence"], item)).toBe(true);
    expect(evidenceFound(["the real quoted evidence", "quoted evidence here"], item)).toBe(true);
  });

  it("refuses an empty, blank or short quote riding along with a real one", () => {
    expect(evidenceFound(["", "the real quoted evidence"], item)).toBe(false);
    expect(evidenceFound([" ", "the real quoted evidence"], item)).toBe(false);
    expect(evidenceFound(["the", "the real quoted evidence"], item)).toBe(false);
    expect(evidenceFound([], item)).toBe(false);
  });
});
