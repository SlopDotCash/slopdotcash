// spec/backend/identity.md, "The callback claims a pending flow once and clears its verifier before contacting GitHub"
import { describe, expect, it } from "vitest";
import { contentSecurityPolicy } from "../src/identity/signInPage.ts";

describe("identity signInPage content security policy", () => {
  it("a nonce cannot rewrite the policy", () => {
    const policy = contentSecurityPolicy("x'; script-src 'unsafe-inline");
    expect(policy).toContain("script-src 'none'");
    expect(policy).not.toContain("unsafe-inline'; base-uri");
    expect(contentSecurityPolicy("")).toContain("script-src 'none'");
    expect(contentSecurityPolicy("a b")).toContain("script-src 'none'");
    expect(contentSecurityPolicy("a".repeat(129))).toContain("script-src 'none'");
  });

  it("keeps a plain nonce", () => {
    expect(contentSecurityPolicy("nonce-1")).toContain("script-src 'nonce-nonce-1'");
    expect(contentSecurityPolicy("abc123_-+/=")).toContain("script-src 'nonce-abc123_-+/='");
  });
});
