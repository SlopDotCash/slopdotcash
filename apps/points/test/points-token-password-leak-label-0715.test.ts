// spec/points/census.md, "Every retained item has a deterministic, fail-closed selection decision with all its reasons"
import { describe, expect, it } from "vitest";
import { isSecuritySensitiveLabel } from "../src/kernels/scoring/selection.ts";

describe("token, password and api-key leak labels", () => {
  it("reads them as security-sensitive like credential and secret leaks", () => {
    expect(isSecuritySensitiveLabel("credential-leak")).toBe(true);
    expect(isSecuritySensitiveLabel("token-leak")).toBe(true);
    expect(isSecuritySensitiveLabel("password leak")).toBe(true);
    expect(isSecuritySensitiveLabel("api-key-leak")).toBe(true);
    expect(isSecuritySensitiveLabel("api key leak")).toBe(true);
  });

  it("keeps non-leak labels not security-sensitive", () => {
    expect(isSecuritySensitiveLabel("token")).toBe(false);
    expect(isSecuritySensitiveLabel("api-key")).toBe(false);
    expect(isSecuritySensitiveLabel("passwordless")).toBe(false);
    expect(isSecuritySensitiveLabel("bug")).toBe(false);
  });
});
