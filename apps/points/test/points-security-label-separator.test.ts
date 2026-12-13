// spec/points/census.md, "Every retained item has a deterministic, fail-closed selection decision with all its reasons"
import { describe, expect, it } from "vitest";
import { hasSecurityLabel, isSecuritySensitiveLabel } from "../src/kernels/scoring/selection.ts";

describe("security-sensitive labels", () => {
  it("reads a security word set off by a colon or slash as a security label", () => {
    expect(isSecuritySensitiveLabel("security: critical")).toBe(true);
    expect(isSecuritySensitiveLabel("security/cve")).toBe(true);
    expect(isSecuritySensitiveLabel("type: security")).toBe(true);
    expect(hasSecurityLabel(["bug", "vulnerability: high"])).toBe(true);
  });

  it("keeps the existing separators and non-matches", () => {
    expect(isSecuritySensitiveLabel("security")).toBe(true);
    expect(isSecuritySensitiveLabel("credential-leak")).toBe(true);
    expect(isSecuritySensitiveLabel("secret leak")).toBe(true);
    expect(isSecuritySensitiveLabel("securityx")).toBe(false);
    expect(isSecuritySensitiveLabel("insecurity")).toBe(false);
    expect(isSecuritySensitiveLabel("bug")).toBe(false);
  });
});
