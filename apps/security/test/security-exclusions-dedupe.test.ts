// spec/security/terms.md, "Exclusions are frozen with the terms and stay advice"
import { describe, expect, it } from "vitest";
import { SECURITY_DEFAULT_EXCLUSIONS, securityExclusions } from "../src/program/exclusions.ts";

describe("security exclusions", () => {
  it("lists a repeated exclusion once", () => {
    const repeated = SECURITY_DEFAULT_EXCLUSIONS[0] ?? "";
    const listed = securityExclusions({ excludedFindings: [repeated, "Program only", "Program only"] });
    expect(listed.filter((line) => line === repeated)).toHaveLength(1);
    expect(listed.filter((line) => line === "Program only")).toHaveLength(1);
    expect(listed).toHaveLength(SECURITY_DEFAULT_EXCLUSIONS.length + 1);
  });
});
