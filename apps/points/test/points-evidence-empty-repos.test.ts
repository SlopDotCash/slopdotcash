// spec/points/scoringPolicy.md, "A scored source records its provenance and keeps the 10-Point minimum"
import { describe, expect, it } from "vitest";
import { trustedArtifacts } from "../src/collect/evidence/policy.vibe";

const uuid = "12345678-1234-1234-1234-123456789abc";

describe("points evidence trustedArtifacts with empty repository list", () => {
  it("rejects empty-slug legacy asset and release upload URLs when repositories is empty", () => {
    const body = [
      `https://github.com//assets/42/${uuid}`,
      "https://github.com//releases/download/pr-evidence/backend.log",
      "https://github.com//releases/download/pr-evidence-2/report.json",
    ].join("\n");

    expect(trustedArtifacts(body, [])).toEqual([]);
  });

  it("still accepts repository-independent GitHub user-attachments when repositories is empty", () => {
    const attachment = `https://github.com/user-attachments/assets/${uuid}`;
    const body = [
      `https://github.com//assets/42/${uuid}`,
      `![shot](${attachment})`,
    ].join("\n");

    expect(trustedArtifacts(body, []).map((artifact) => ({
      identity: artifact.identity,
      kind: artifact.kind,
      presentation: artifact.presentation,
    }))).toEqual([
      { identity: attachment, kind: "opaque-upload", presentation: "image" },
    ]);
  });

  it("accepts matching repository-scoped legacy and release artifacts when repositories is non-empty", () => {
    const legacy = `https://github.com/slopdotcash/slopdotcash/assets/42/${uuid}`;
    const release = "https://github.com/slopdotcash/slopdotcash/releases/download/pr-evidence/backend.log";
    const body = [legacy, release].join("\n");

    expect(trustedArtifacts(body, ["slopdotcash/slopdotcash"]).map((artifact) => ({
      identity: artifact.identity,
      kind: artifact.kind,
    }))).toEqual([
      { identity: legacy, kind: "opaque-upload" },
      { identity: release, kind: "release-upload" },
    ]);
  });
});
