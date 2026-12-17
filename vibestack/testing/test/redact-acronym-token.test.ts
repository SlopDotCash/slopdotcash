import { describe, expect, it } from "vitest";
import { isSecretKeyName } from "../../redact.ts";

describe("isSecretKeyName acronym names", () => {
  it("splits an acronym from the word after it", () => {
    expect(isSecretKeyName("APIToken")).toBe(true);
    expect(isSecretKeyName("JWTSecret")).toBe(true);
    expect(isSecretKeyName("APIKey")).toBe(true);
    expect(isSecretKeyName("accessToken")).toBe(true);
    expect(isSecretKeyName("tokenCount")).toBe(false);
    expect(isSecretKeyName("APIResponse")).toBe(false);
  });
});
