// spec/backend/identity.md, "The callback claims a pending flow once and clears its verifier before contacting GitHub"
import { describe, expect, it } from "vitest";
import { contentSecurityPolicy, signedInPage } from "../src/identity/signInPage.ts";

describe("sign-in page nonce", () => {
  it("keeps a nonce from writing its own policy directive", () => {
    const policy = contentSecurityPolicy("x'; script-src *; '");
    expect(policy).not.toContain("script-src *");
    expect(policy).toContain("script-src 'nonce-xscript-src'");
    expect(signedInPage("https://slop.cash", "a'b")).toContain('nonce="ab"');
    expect(contentSecurityPolicy("abc123")).toContain("script-src 'nonce-abc123'");
  });
});
