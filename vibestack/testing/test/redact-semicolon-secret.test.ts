import { describe, expect, it } from "vitest";
import { findSecrets, redactUrl } from "../../redact.ts";

describe("semicolon-separated secret parameters", () => {
  it("redacts a secret after a semicolon separator", () => {
    expect(redactUrl("https://example.test/?a=1;token=secret-value")).not.toContain("secret-value");
  });
  it("finds a secret after a semicolon separator", () => {
    expect(findSecrets({ url: "https://example.test/?a=1;token=secret-value" })).not.toEqual([]);
  });
  it("still redacts an ampersand-separated secret", () => {
    expect(redactUrl("https://example.test/?a=1&token=secret-value")).not.toContain("secret-value");
  });
});
