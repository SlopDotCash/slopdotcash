import { describe, expect, it } from "@effect/vitest";
import { findSecrets, isSecretKeyName, REDACTED, redactPayload } from "../../redact.ts";

describe("secret fields named for what they hold", () => {
  it("redacts a token, key or signature value, not only a field ending in token or key", () => {
    for (const key of ["accessTokenValue", "refresh_token_value", "apiKeyValue", "tokenString", "keyMaterial", "signatureValue"]) {
      expect(isSecretKeyName(key), key).toBe(true);
    }
    expect(redactPayload({ accessTokenValue: "live-secret", token_type: "Bearer" })).toEqual({
      accessTokenValue: REDACTED,
      token_type: "Bearer",
    });
    expect(findSecrets({ apiKeyValue: "live-secret" }).length).toBeGreaterThan(0);
  });

  it("leaves counts, types and identifiers alone", () => {
    for (const key of ["token_count", "token_type", "key_id", "primary_key", "author", "keyboard", "signature_algorithm"]) {
      expect(isSecretKeyName(key), key).toBe(false);
    }
    expect(isSecretKeyName("access_token")).toBe(true);
  });
});
