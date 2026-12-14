// spec/contributor/artifactTransport.md, "Each request carries a credential only at the GitHub authority"
import { expect, test } from "vitest";
import { carriesGitHubCredential, trustedArtifacts, trustedDownloadUrl } from "../src/artifacts/policy.ts";

const asset = "user-attachments/assets/12345678-1234-1234-1234-123456789abc";

test("a trusted artifact host spelled with a DNS root dot is the same host", () => {
  const plain = trustedArtifacts(`https://github.com/${asset}`, []);
  const dotted = trustedArtifacts(`https://github.com./${asset}`, []);
  expect(plain).toHaveLength(1);
  expect(dotted).toHaveLength(1);
  expect(dotted[0]?.identity).toBe(plain[0]?.identity);
  expect(trustedArtifacts(`https://github.com/${asset} https://github.com./${asset}`, [])).toHaveLength(1);
});

test("download and credential checks read the root-dot host spelling", () => {
  expect(trustedDownloadUrl("https://github.com./owner/repo/releases/download/v1/file.txt")).not.toBeNull();
  expect(carriesGitHubCredential("https://github.com./owner/repo")).toBe(true);
  expect(trustedDownloadUrl("https://github.com../owner/repo/file.txt")).toBeNull();
  expect(carriesGitHubCredential("https://github.com.evil.example/owner/repo")).toBe(false);
  expect(carriesGitHubCredential("https://user@github.com./owner/repo")).toBe(false);
});
