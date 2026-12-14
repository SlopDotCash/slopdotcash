import { describe, expect, it } from "vitest";
import { findSecrets, isSecretKeyName, redactPayload } from "../../redact.ts";

describe("secret key names with a suffix word", () => {
  it("redacts and reports plain secrets under suffixed credential names", () => {
    for (const key of ["apiKeyValue", "tokenValue", "privateKeyHex", "accessTokenString", "x-api-key-2", "sessionIdValue"]) {
      expect(isSecretKeyName(key)).toBe(true);
      expect(redactPayload({ [key]: "plain-secret" })).toEqual({ [key]: "[REDACTED]" });
      expect(findSecrets({ [key]: "plain-secret" }).length).toBeGreaterThan(0);
    }
  });

  it("keeps the safe telemetry names readable", () => {
    for (const key of ["token_count", "tokens", "token_usage", "primary_key", "keyboard"]) {
      expect(isSecretKeyName(key)).toBe(false);
    }
  });
});
