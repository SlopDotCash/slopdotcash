// spec/contributor/artifactTransport.md, "Each request carries a credential only at the GitHub authority"
import { describe, expect, it } from "vitest";
import { trustedArtifacts } from "../src/artifacts/policy.ts";

const upload = "https://github.com/user-attachments/assets/aaaaaaaa-1111-2222-3333-444444444444";

describe("trustedArtifacts bare URLs in Markdown wrapping", () => {
  it("reads a bold, italic, struck, or table-cell bare URL as the same artifact", () => {
    for (const wrapped of [`**${upload}**`, `_${upload}_`, `~~${upload}~~`, `| ${upload} |`, `**${upload}**.`]) {
      const artifacts = trustedArtifacts(wrapped, []);
      expect(artifacts).toHaveLength(1);
      expect(artifacts[0]?.identity).toBe(upload);
    }
  });

  it("keeps a release filename ending in an underscore intact", () => {
    const release = "https://github.com/octo/repo/releases/download/pr-evidence/notes_";
    const artifacts = trustedArtifacts(release, ["octo/repo"]);
    expect(artifacts).toHaveLength(1);
    expect(artifacts[0]?.identity).toBe(release);
  });
});
