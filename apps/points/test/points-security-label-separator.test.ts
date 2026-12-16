import { describe, expect, it } from "vitest";
import { isSecuritySensitiveLabel } from "../src/kernels/scoring/selection.ts";
describe("security label separator", () => {
  it("a slash or colon separates a security label word", () => {
    expect(isSecuritySensitiveLabel("security/critical")).toBe(true);
    expect(isSecuritySensitiveLabel("area/security")).toBe(true);
    expect(isSecuritySensitiveLabel("security:critical")).toBe(true);
    expect(isSecuritySensitiveLabel("securityx")).toBe(false);
    expect(isSecuritySensitiveLabel("insecurity")).toBe(false);
  });
});
