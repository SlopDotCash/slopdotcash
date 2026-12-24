// spec/points/census.md, "Every retained item has a deterministic, fail-closed selection decision with all its reasons"
import { describe, expect, it } from "vitest";
import { isSecuritySensitiveLabel } from "../src/kernels/scoring/selection.ts";

describe("vulnerabilities labels", () => {
  it("reads the plural form as security-sensitive", () => {
    expect(isSecuritySensitiveLabel("vulnerability")).toBe(true);
    expect(isSecuritySensitiveLabel("vulnerabilities")).toBe(true);
    expect(isSecuritySensitiveLabel("type-vulnerabilities")).toBe(true);
    expect(isSecuritySensitiveLabel("vulnerabilities-found")).toBe(true);
  });

  it("keeps glued forms unmatched", () => {
    expect(isSecuritySensitiveLabel("vulnerabilitiesx")).toBe(false);
    expect(isSecuritySensitiveLabel("invulnerabilities")).toBe(false);
    expect(isSecuritySensitiveLabel("vulnerable")).toBe(false);
  });
});
