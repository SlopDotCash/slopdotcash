// spec/contributor/artifactTransport.md, "Each request carries a credential only at the GitHub authority"
import { describe, expect, it } from "vitest";
import { trustedArtifacts } from "../src/artifacts/policy.ts";

const assetUrl = "https://github.com/user-attachments/assets/11111111-1111-1111-1111-111111111111";

describe("trustedArtifacts bare URL markdown wrapping", () => {
  it("keeps a bare upload URL wrapped in emphasis, strikethrough or a table cell", () => {
    for (const wrapped of [`**${assetUrl}**`, `*${assetUrl}*`, `__${assetUrl}__`, `~~${assetUrl}~~`, `|${assetUrl}|`, `**${assetUrl}.**`]) {
      expect(trustedArtifacts(wrapped, []).map((artifact) => artifact.url)).toEqual([assetUrl]);
    }
  });

  it("keeps plain, punctuated and linked upload URLs as before", () => {
    expect(trustedArtifacts(assetUrl, []).map((artifact) => artifact.url)).toEqual([assetUrl]);
    expect(trustedArtifacts(`see ${assetUrl}.`, []).map((artifact) => artifact.url)).toEqual([assetUrl]);
    expect(trustedArtifacts(`[log](${assetUrl})`, []).map((artifact) => artifact.url)).toEqual([assetUrl]);
  });
});
