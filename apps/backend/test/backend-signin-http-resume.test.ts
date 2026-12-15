// spec/backend/identity.md, "The callback claims a pending flow once and clears its verifier before contacting GitHub"
import { describe, expect, it } from "vitest";
import { signedInPage } from "../src/identity/signInPage.ts";

describe("identity signInPage resume", () => {
  it("resumes an http address spelled in any letter case, and still omits resume for https", () => {
    expect(signedInPage("HTTP://localhost:3000/dashboard", "nonce-1")).toContain('window.location.replace("HTTP://localhost:3000/dashboard")');
    expect(signedInPage("http://localhost:3000/dashboard", "nonce-2")).toContain('window.location.replace("http://localhost:3000/dashboard")');
    expect(signedInPage("https://slop.cash", "nonce-3")).not.toContain("window.location.replace");
  });
});
