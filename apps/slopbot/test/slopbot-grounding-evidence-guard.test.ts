// spec/slopbot/closure.md, "Grounding and the duplicate relation are checked by the service, never taken from the model"
import { describe, expect, it } from "vitest";
import { evidenceFound } from "../src/review/grounding.ts";

describe("evidenceFound", () => {
  it("finds substantive quoted evidence", () => {
    expect(evidenceFound(["a substantive quote"], "a substantive quote here")).toBe(true);
  });

  it("does not let an empty or short quote ride along", () => {
    expect(evidenceFound(["a substantive quote", ""], "a substantive quote here")).toBe(false);
    expect(evidenceFound(["a substantive quote", "ab"], "a substantive quote ab")).toBe(false);
    expect(evidenceFound([], "a substantive quote here")).toBe(false);
  });
});
