import { describe, expect, it } from "vitest";
import { scanNeedsSpecialist } from "../src/admission/specialist.ts";
describe("cased specialist verdict", () => {
  it("a cased or padded clean verdict needs no specialist", () => {
    expect(scanNeedsSpecialist(" No-Findings ", " LOW ", false, false, false)).toBe(false);
    expect(scanNeedsSpecialist("findings", "low", false, false, false)).toBe(true);
  });
});
