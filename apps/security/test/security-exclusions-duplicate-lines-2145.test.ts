// spec/security/terms.md, "Exclusions are frozen with the terms and stay advice"
import { describe, expect, it } from "vitest";
import { SECURITY_DEFAULT_EXCLUSIONS, securityExclusions } from "../src/program/exclusions.ts";

describe("a programme exclusion repeating a default line", () => {
  it("is listed once, and blank or repeated programme lines add nothing", () => {
    const repeated = SECURITY_DEFAULT_EXCLUSIONS[0] ?? "";
    const lines = securityExclusions({ excludedFindings: [`  ${repeated}  `, "", "   ", "No findings against the mobile app", "No findings against the mobile app"] });
    expect(lines).toEqual([...SECURITY_DEFAULT_EXCLUSIONS, "No findings against the mobile app"]);
  });

  it("still lists the defaults alone and keeps an ordinary programme line", () => {
    expect(securityExclusions(null)).toEqual([...SECURITY_DEFAULT_EXCLUSIONS]);
    expect(securityExclusions({ excludedFindings: ["  No findings against the mobile app  "] })).toEqual([
      ...SECURITY_DEFAULT_EXCLUSIONS,
      "No findings against the mobile app",
    ]);
  });
});
