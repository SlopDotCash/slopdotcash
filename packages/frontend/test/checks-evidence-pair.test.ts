// spec/slopbot/humanChecks.md, "A hands-on check is delivered only with a bounded evidence digest beside the verdict and notes"
import { describe, expect, it } from "vitest";
import { evidencePairComplete } from "../src/screens/checks/text.ts";

const digest = "a".repeat(64);

describe("check evidence pair", () => {
  it("refuses a typed size with no digest instead of dropping it (spec/slopbot/humanChecks.md, \"A hands-on check is delivered only with a bounded evidence digest beside the verdict and notes\")", () => {
    expect(evidencePairComplete(false, "", "4096")).toBe(false);
    expect(evidencePairComplete(false, "", "not-a-size")).toBe(false);
    expect(evidencePairComplete(false, "", "")).toBe(true);
    expect(evidencePairComplete(false, digest, "4096")).toBe(true);
    expect(evidencePairComplete(true, "", "")).toBe(false);
    expect(evidencePairComplete(true, digest, "")).toBe(false);
  });
});
