// spec/points/scoringPolicy.md, "A scored source records its provenance and keeps the 10-Point minimum"
import { describe, expect, it } from "vitest";
import { selectUniqueVerifiedEvidence, type RankedArtifact, type VerifiedArtifact } from "../src/kernels/scoring/evidence.ts";

function ranked(identity: string, sha: string, rank: number): RankedArtifact {
  const artifact: VerifiedArtifact = {
    sourceId: `source-${rank}`,
    pullRequestId: "pr-1",
    sourceUpdatedAt: "2026-12-25T00:00:00Z",
    sourceBody: "evidence",
    artifactIdentity: identity,
    category: "logs",
    contentSha256: sha,
  };
  return { artifact, pullRequestRank: rank, identityRank: rank };
}

describe("unique verified evidence", () => {
  it("an empty identity or digest does not claim a later artifact", () => {
    const kept = selectUniqueVerifiedEvidence([
      ranked("", "", 0),
      ranked("artifact-b", "", 1),
      ranked("", "b".repeat(64), 2),
    ]);
    expect(kept).toHaveLength(3);
  });

  it("a real repeated identity or digest still claims once", () => {
    const kept = selectUniqueVerifiedEvidence([
      ranked("artifact-a", "a".repeat(64), 0),
      ranked("artifact-a", "c".repeat(64), 1),
      ranked("artifact-d", "a".repeat(64), 2),
    ]);
    expect(kept).toHaveLength(1);
  });
});
