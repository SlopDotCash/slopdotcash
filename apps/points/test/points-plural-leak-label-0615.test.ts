// spec/points/census.md, "Every retained item has a deterministic, fail-closed selection decision with all its reasons"
import { describe, expect, it } from "vitest";
import { isSecuritySensitiveLabel } from "../src/kernels/scoring/selection.ts";

describe("plural leak labels", () => {
  it("reads a plural stem or plural leak as security-sensitive", () => {
    expect(isSecuritySensitiveLabel("credential-leak")).toBe(true);
    expect(isSecuritySensitiveLabel("credentials-leak")).toBe(true);
    expect(isSecuritySensitiveLabel("secrets leak")).toBe(true);
    expect(isSecuritySensitiveLabel("secret-leaks")).toBe(true);
  });

  it("keeps a bare plural stem unmatched", () => {
    expect(isSecuritySensitiveLabel("credentials")).toBe(false);
    expect(isSecuritySensitiveLabel("secrets")).toBe(false);
    expect(isSecuritySensitiveLabel("credentialing-leak")).toBe(false);
    expect(isSecuritySensitiveLabel("leak")).toBe(false);
  });
});
