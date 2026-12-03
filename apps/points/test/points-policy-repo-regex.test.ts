// spec/points/scoringPolicy.md, "A scored source records its provenance and keeps the 10-Point minimum"
import { describe, expect, it } from "vitest";
import { trustedArtifacts } from "../src/collect/evidence/policy.vibe";

const assetUuid = "11111111-1111-1111-1111-111111111111";

describe("trustedArtifacts repository path matching", () => {
  it("escapes regex metacharacters in repository names without throwing or over-matching", () => {
    const plusUrl = `https://github.com/org/c++/assets/1/${assetUuid}`;
    expect(trustedArtifacts(plusUrl, ["org/c++"])).toHaveLength(1);

    const wildcardUrl = `https://github.com/org/anything/assets/1/${assetUuid}`;
    expect(trustedArtifacts(wildcardUrl, ["org/a.*b"])).toHaveLength(0);
    expect(trustedArtifacts(`https://github.com/org/a.*b/assets/1/${assetUuid}`, ["org/a.*b"])).toHaveLength(1);

    expect(trustedArtifacts(`https://github.com/org/aaab/assets/1/${assetUuid}`, ["org/a+b"])).toHaveLength(0);
    expect(trustedArtifacts(`https://github.com/org/ab/assets/1/${assetUuid}`, ["org/a?b"])).toHaveLength(0);
  });

  it("continues matching standard owner/repo asset and release URLs", () => {
    const releaseUrl = "https://github.com/acme/widget.js/releases/download/pr-evidence/report.json";
    expect(trustedArtifacts(releaseUrl, ["acme/widget.js"])).toHaveLength(1);
    expect(trustedArtifacts("https://github.com/acme/widgetXjs/releases/download/pr-evidence/report.json", ["acme/widget.js"])).toHaveLength(0);
  });
});
