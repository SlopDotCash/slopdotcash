import { describe, expect, it } from "vitest";
import { isSecretKeyName, redactPayload } from "../../redact.ts";

describe("isSecretKeyName", () => {
  it("a token value field is still a secret field", () => {
    expect(isSecretKeyName("tokenValue")).toBe(true);
    expect(isSecretKeyName("api_key_value")).toBe(true);
    expect(isSecretKeyName("privateKeyValue")).toBe(true);
    expect(redactPayload({ tokenValue: "abc123" })).toEqual({ tokenValue: "[REDACTED]" });
    expect(isSecretKeyName("token_count")).toBe(false);
    expect(isSecretKeyName("primary_key")).toBe(false);
  });
});
