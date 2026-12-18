// spec/security/terms.md, "Exclusions are frozen with the terms and stay advice"
import { describe, expect, it } from "vitest";
import { SECURITY_DEFAULT_EXCLUSIONS, securityExclusions } from "../src/program/exclusions.ts";

describe("securityExclusions", () => {
  it("lists an owner line that repeats a default, or itself, only once", () => {
    const repeated = SECURITY_DEFAULT_EXCLUSIONS[3] ?? "";
    const lines = securityExclusions({
      excludedFindings: [repeated.toLowerCase(), " Reports filed before this program opened ", "reports filed before this program opened"],
    });
    expect(lines).toEqual([...SECURITY_DEFAULT_EXCLUSIONS, " Reports filed before this program opened "]);
  });

  it("keeps distinct owner lines beside the defaults", () => {
    expect(securityExclusions({ excludedFindings: ["Reports filed before this program opened"] })).toEqual([
      ...SECURITY_DEFAULT_EXCLUSIONS,
      "Reports filed before this program opened",
    ]);
    expect(securityExclusions(undefined)).toEqual([...SECURITY_DEFAULT_EXCLUSIONS]);
  });
});
