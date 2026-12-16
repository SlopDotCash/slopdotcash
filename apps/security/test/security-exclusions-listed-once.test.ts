import { describe, expect, it } from "vitest";
import { SECURITY_DEFAULT_EXCLUSIONS, securityExclusions } from "../src/program/exclusions.ts";
describe("exclusions listed once", () => {
  it("a repeated exclusion is listed once", () => {
    const first = SECURITY_DEFAULT_EXCLUSIONS[0] ?? "";
    const listed = securityExclusions({ excludedFindings: [first, "Custom exclusion", "Custom exclusion"] });
    expect(listed.filter((line) => line === first)).toHaveLength(1);
    expect(listed.filter((line) => line === "Custom exclusion")).toHaveLength(1);
    expect(listed).toHaveLength(SECURITY_DEFAULT_EXCLUSIONS.length + 1);
  });
});
