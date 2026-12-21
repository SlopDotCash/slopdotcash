import { describe, expect, it } from "vitest";
import { scanNeedsSpecialist } from "../src/admission/specialist.ts";

describe("scan specialist", () => {
  it("does not escalate a padded clean verdict", () => {
    expect(scanNeedsSpecialist(" no-findings ", " Low ", false, false, false)).toBe(false);
    expect(scanNeedsSpecialist("no-findings", "low", true, false, false)).toBe(true);
    expect(scanNeedsSpecialist("findings", "low", false, false, false)).toBe(true);
    expect(scanNeedsSpecialist("no-findings", "high", false, false, false)).toBe(true);
  });
});
