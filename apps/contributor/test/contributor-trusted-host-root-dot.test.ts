// spec/contributor/artifactTransport.md, "Each request carries a credential only at the GitHub authority"
import { describe, expect, it } from "vitest";
import { carriesGitHubCredential, trustedDownloadUrl } from "../src/artifacts/policy.ts";

const citation = `spec/contributor/artifactTransport.md, "Each request carries a credential only at the GitHub authority"`;

describe("trusted artifact hosts", () => {
  it(`reads a trusted artifact host with its root dot (${citation})`, () => {
    expect(trustedDownloadUrl("https://github.com./acme/repo/releases/download/v1/a.zip")?.hostname).toBe("github.com.");
    expect(trustedDownloadUrl("https://objects.githubusercontent.com./a/b")).not.toBeNull();
    expect(trustedDownloadUrl("https://github.com../acme/repo")).toBeNull();
    expect(trustedDownloadUrl("https://github.com.evil.example/acme/repo")).toBeNull();
    expect(carriesGitHubCredential("https://github.com./acme/repo")).toBe(true);
    expect(carriesGitHubCredential("https://github.com../acme/repo")).toBe(false);
    expect(carriesGitHubCredential("https://api.github.com./acme/repo")).toBe(false);
  });
});
