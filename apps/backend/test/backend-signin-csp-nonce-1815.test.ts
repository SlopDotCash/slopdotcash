// spec/backend/identity.md, "The callback claims a pending flow once and clears its verifier before contacting GitHub"
import { describe, expect, it } from "vitest";
import { contentSecurityPolicy } from "../src/identity/signInPage.ts";

describe("sign-in content security policy nonce", () => {
  it("keeps a malformed nonce inside its directive", () => {
    expect(contentSecurityPolicy("nonce-1")).toContain("script-src 'nonce-nonce-1';");
    const broken = contentSecurityPolicy("x'; script-src 'unsafe-inline");
    expect(broken).not.toContain("unsafe-inline'; base-uri");
    expect(broken).not.toContain("nonce-x");
    expect(contentSecurityPolicy("a b;c")).not.toContain("nonce-");
  });
});
