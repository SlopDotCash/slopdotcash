// spec/points/scoringPolicy.md, "A scored source records its provenance and keeps the 10-Point minimum"
import { describe, expect, it } from "vitest";
import { assessEvidence, evidenceCategoryRank, evidenceWeight } from "../src/kernels/scoring/evidence.ts";

const source = { id: "s1", kind: "body", authorBot: false, artifactId: "pr1", updatedAt: "2026-12-01T00:00:00.000Z", body: "proof" };
const artifact = { sourceId: "s1", pullRequestId: "pr1", sourceUpdatedAt: source.updatedAt, sourceBody: "proof", artifactIdentity: "a1", category: "video" as const, contentSha256: "0".repeat(64) };

describe("evidence category recording spelling", () => {
  it("names a padded evidence category the same as an ordinary one", () => {
    expect(evidenceWeight(" Video " as never)).toBe(2);
    expect(evidenceCategoryRank(" Video " as never)).toBe(1);
    const padded = assessEvidence([{ ...source, id: " s1 ", kind: " Body ", artifactId: " pr1 " }], [{ ...artifact, sourceId: " s1 ", pullRequestId: " pr1 ", artifactIdentity: " a1 ", category: " Video " as never }]);
    expect(padded).toEqual(assessEvidence([source], [artifact]));
  });

  it("still names an ordinary evidence category as before", () => {
    expect(evidenceWeight("video")).toBe(2);
    expect(evidenceWeight("logs")).toBe(1);
    expect(evidenceCategoryRank("video")).toBe(1);
    expect(assessEvidence([source], [artifact]).points).toBe(2);
  });
});
