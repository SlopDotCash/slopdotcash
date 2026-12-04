// spec/contributor/artifactTransport.md, "Each request carries a credential only at the GitHub authority"
import { describe, expect, it } from "vitest";
import { carriesGitHubCredential } from "../src/artifacts/policy.ts";

describe("carriesGitHubCredential authority enforcement", () => {
  it("allows canonical HTTPS GitHub authority URLs", () => {
    expect(carriesGitHubCredential("https://github.com/acme/repo/assets/1/11111111-1111-1111-1111-111111111111")).toBe(true);
    expect(carriesGitHubCredential("https://GITHUB.COM/user-attachments/assets/11111111-1111-1111-1111-111111111111")).toBe(true);
    expect(carriesGitHubCredential("https://github.com:443/acme/repo")).toBe(true);
  });

  it("rejects non-HTTPS schemes, explicit non-default ports, and embedded userinfo", () => {
    expect(carriesGitHubCredential("http://github.com/acme/repo")).toBe(false);
    expect(carriesGitHubCredential("https://github.com:8443/acme/repo")).toBe(false);
    expect(carriesGitHubCredential("https://user:pass@github.com/acme/repo")).toBe(false);
    expect(carriesGitHubCredential("https://user@github.com/acme/repo")).toBe(false);
    expect(carriesGitHubCredential("https://objects.githubusercontent.com/acme/repo")).toBe(false);
    expect(carriesGitHubCredential("not-a-url")).toBe(false);
  });
});
