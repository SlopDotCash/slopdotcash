// spec/points/scoringPolicy.md, "A scored source records its provenance and keeps the 10-Point minimum"
import { describe, expect, it } from "vitest";
import { selectUniqueVerifiedEvidence, type RankedArtifact } from "../src/kernels/scoring/evidence.ts";

const ranked = (identity: string, sha: string, rank: number): RankedArtifact => ({
  artifact: {
    sourceId: identity,
    pullRequestId: "pull-1",
    sourceUpdatedAt: "2026-12-01T00:00:00.000Z",
    sourceBody: "body",
    artifactIdentity: identity,
    category: "logs",
    contentSha256: sha,
  },
  pullRequestRank: 0,
  identityRank: rank,
});

describe("selectUniqueVerifiedEvidence", () => {
  it("does not treat two empty identities or digests as the same artifact", () => {
    const kept = selectUniqueVerifiedEvidence([ranked("a", "", 0), ranked("b", "", 1), ranked("", "sha-a", 2), ranked("", "sha-b", 3)]);
    expect(kept.map((artifact) => artifact.artifactIdentity)).toEqual(["a", "b", "", ""]);
  });

  it("still drops a repeated identity or digest", () => {
    const kept = selectUniqueVerifiedEvidence([ranked("a", "sha-a", 0), ranked("a", "sha-b", 1), ranked("b", "sha-a", 2)]);
    expect(kept.map((artifact) => artifact.artifactIdentity)).toEqual(["a"]);
  });
});
