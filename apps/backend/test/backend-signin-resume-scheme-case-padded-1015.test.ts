// spec/backend/identity.md, "The callback claims a pending flow once and clears its verifier before contacting GitHub"
import { describe, expect, it } from "vitest";
import { signedInPage } from "../src/identity/signInPage.ts";

describe("signed-in resume scheme reading", () => {
  it("resumes an http site written in capitals or padded, and only an http site", () => {
    expect(signedInPage(" HTTP://localhost:3000/dashboard ", "nonce-1")).toContain(
      'window.location.replace("HTTP://localhost:3000/dashboard")',
    );
    expect(signedInPage("http://localhost:3000/dashboard", "nonce-2")).toContain(
      'window.location.replace("http://localhost:3000/dashboard")',
    );
    expect(signedInPage("https://slop.cash", "nonce-3")).not.toContain("window.location.replace");
    expect(signedInPage(" javascript:alert(1) ", "nonce-4")).not.toContain("window.location.replace");
  });
});
