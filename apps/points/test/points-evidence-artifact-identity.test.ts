// spec/points/scoringPolicy.md, "A scored source records its provenance and keeps the 10-Point minimum"
import { describe, expect, it } from "vitest";
import { artifactIdentity } from "@repo/contributor/artifacts/policy";
import { trustedArtifacts } from "../src/collect/evidence/policy.vibe";

const uuid = "abcdef01-2345-6789-abcd-ef0123456789";

describe("points evidence trusted artifact identity", () => {
  it("treats case variants of the same GitHub artifact as one artifact", () => {
    const attachment = `https://github.com/user-attachments/assets/${uuid}`;
    const attachmentCase = `https://github.com/user-attachments/assets/${uuid.toUpperCase()}`;
    expect(trustedArtifacts(`![a](${attachment}) ![b](${attachmentCase})`, [])).toHaveLength(1);

    const asset = `https://github.com/acme/widget/assets/12/${uuid}`;
    const assetCase = `https://github.com/ACME/WIDGET/assets/012/${uuid.toUpperCase()}`;
    expect(trustedArtifacts(`![a](${asset}) ![b](${assetCase})`, ["acme/widget"])).toHaveLength(1);

    const release = "https://github.com/acme/widget/releases/download/pr-evidence/shot.png";
    const releaseCase = "https://github.com/ACME/WIDGET/releases/download/pr-evidence/shot.png";
    const releaseFileCase = "https://github.com/acme/widget/releases/download/pr-evidence/SHOT.png";
    expect(trustedArtifacts(`![a](${release}) ![b](${releaseCase})`, ["acme/widget"])).toHaveLength(1);
    expect(trustedArtifacts(`![a](${release}) ![b](${releaseFileCase})`, ["acme/widget"])).toHaveLength(2);
  });

  it("collector identity folds only case-insensitive segments", () => {
    const release = "https://github.com/acme/widget/releases/download/pr-evidence/shot.png";
    expect(artifactIdentity(new URL("https://github.com/ACME/WIDGET/releases/download/pr-evidence/shot.png"))).toBe(artifactIdentity(new URL(release)));
    expect(artifactIdentity(new URL("https://github.com/acme/widget/releases/download/pr-evidence/SHOT.png"))).not.toBe(artifactIdentity(new URL(release)));
    expect(artifactIdentity(new URL("https://github.com/acme/widget/releases/download/PR-EVIDENCE/shot.png"))).not.toBe(artifactIdentity(new URL(release)));
    expect(artifactIdentity(new URL(`https://github.com/ACME/WIDGET/assets/012/${uuid.toUpperCase()}`)))
      .toBe(artifactIdentity(new URL(`https://github.com/acme/widget/assets/12/${uuid}`)));
  });
});
