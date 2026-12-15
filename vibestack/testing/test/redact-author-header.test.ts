import { describe, expect, it } from "vitest";
import { isSecretHeaderName, redactHeaders } from "../../redact.ts";

describe("secret header names", () => {
  it("does not redact a header that only contains a secret word inside another word", () => {
    expect(isSecretHeaderName("x-author")).toBe(false);
    expect(isSecretHeaderName("x-keyboard-layout")).toBe(false);
    expect(redactHeaders({ "x-author": "ada" })).toEqual({ "x-author": "ada" });
  });
  it("still redacts the secret words themselves", () => {
    for (const name of ["authorization", "x-api-key", "x-auth-token", "x-csrf-token", "stripe-signature", "cookie"]) {
      expect(isSecretHeaderName(name)).toBe(true);
    }
  });
});
