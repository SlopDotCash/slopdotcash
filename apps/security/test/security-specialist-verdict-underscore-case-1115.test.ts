// spec/security/admission.md, "The primary review decides and an ambiguous or high-risk finding needs the specialist"
import { describe, expect, it } from "vitest";
import { scanNeedsSpecialist } from "../src/admission/specialist.ts";

describe("specialist verdict spelling reading", () => {
  it("reads a capitalised, padded or underscored no-findings/low as itself", () => {
    expect(scanNeedsSpecialist("no-findings", "low", false, false, false)).toBe(false);
    expect(scanNeedsSpecialist("No_Findings", " Low ", false, false, false)).toBe(false);
    expect(scanNeedsSpecialist("no-findings", "high", false, false, false)).toBe(true);
    expect(scanNeedsSpecialist("findings", "low", false, false, false)).toBe(true);
    expect(scanNeedsSpecialist("no-findings", "low", true, false, false)).toBe(true);
  });
});
