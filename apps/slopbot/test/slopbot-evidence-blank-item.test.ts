// spec/slopbot/closure.md, "Grounding and the duplicate relation are checked by the service, never taken from the model"
import { describe, expect, it } from "vitest";
import { evidenceFound } from "../src/review/grounding.ts";

describe("evidence found", () => {
  it("refuses a blank quote beside a real one", () => {
    expect(evidenceFound(["a substantive quote", ""], "a substantive quote")).toBe(false);
    expect(evidenceFound(["a substantive quote", "   "], "a substantive quote   ")).toBe(false);
    expect(evidenceFound([], "a substantive quote")).toBe(false);
  });
  it("still finds substantive quoted evidence", () => {
    expect(evidenceFound(["a substantive quote"], "xx a substantive quote yy")).toBe(true);
    expect(evidenceFound(["missing quote here"], "a substantive quote")).toBe(false);
  });
});
