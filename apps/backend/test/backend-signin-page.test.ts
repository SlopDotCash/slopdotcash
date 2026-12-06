// spec/backend/identity.md, "The callback claims a pending flow once and clears its verifier before contacting GitHub"
import { describe, expect, it } from "vitest";
import { failurePage, signedInPage } from "../src/identity/signInPage.ts";

describe("identity signInPage escaping and href safety", () => {
  it("escapes script-closing sequences inside signedInPage inline JS", () => {
    const html = signedInPage("http://localhost:3000/?next=</script><script>alert(1)</script>", "nonce-1");
    expect(html.split("</script>").length - 1).toBe(1);
    expect(html).toContain("\\u003c/script\\u003e");
  });

  it("preserves normal http resume URLs and omits resume for https", () => {
    const httpHtml = signedInPage("http://localhost:3000/dashboard", "nonce-2");
    expect(httpHtml).toContain('window.location.replace("http://localhost:3000/dashboard")');
    const httpsHtml = signedInPage("https://slop.cash", "nonce-3");
    expect(httpsHtml).not.toContain("window.location.replace");
  });

  it("rejects javascript: and data: schemes in failurePage href while allowing http(s) and root-relative paths", () => {
    const jsHtml = failurePage({ title: "Error", message: "Denied" }, "javascript:alert(1)");
    expect(jsHtml).toContain('<a href="/">Return to Slop</a>');
    expect(jsHtml).not.toContain("javascript:");

    const dataHtml = failurePage({ title: "Error", message: "Denied" }, "data:text/html,<script>alert(1)</script>");
    expect(dataHtml).toContain('<a href="/">Return to Slop</a>');

    const okHttps = failurePage({ title: "Error", message: "Denied" }, "https://slop.cash/projects");
    expect(okHttps).toContain('<a href="https://slop.cash/projects">Return to Slop</a>');

    const okRel = failurePage({ title: "Error", message: "Denied" }, "/projects");
    expect(okRel).toContain('<a href="/projects">Return to Slop</a>');

    const badProtoRel = failurePage({ title: "Error", message: "Denied" }, "//evil.example/phish");
    expect(badProtoRel).toContain('<a href="/">Return to Slop</a>');

    const badBackslash = failurePage({ title: "Error", message: "Denied" }, "/\\evil.example/phish");
    expect(badBackslash).toContain('<a href="/">Return to Slop</a>');
    expect(badBackslash).not.toContain("evil.example");

    const badTab = failurePage({ title: "Error", message: "Denied" }, "/\t/evil.example/phish");
    expect(badTab).toContain('<a href="/">Return to Slop</a>');
    expect(badTab).not.toContain("evil.example");
  });
});
