import { describe, expect, it } from "vitest";
import { assessEvidence, evidenceCategoryRank, evidenceWeight } from "../src/kernels/scoring/evidence.ts";

describe("an evidence category recorded with underscores or spaces", () => {
  it("still ranks, weighs and counts as its category", () => {
    expect(evidenceCategoryRank("domain_artifact" as never)).toBe(4);
    expect(evidenceCategoryRank("Domain Artifact" as never)).toBe(4);
    expect(evidenceCategoryRank("domain-artifact")).toBe(4);
    expect(evidenceWeight("video")).toBe(2);
    const assessed = assessEvidence(
      [{ id: "s1", kind: "body", authorBot: false, artifactId: "pr1", updatedAt: "t1", body: "proof" }],
      [{
        sourceId: "s1", pullRequestId: "pr1", sourceUpdatedAt: "t1", sourceBody: "proof",
        artifactIdentity: "artifact-1", category: "domain_artifact", contentSha256: "abc",
      } as never],
    );
    expect(assessed.categories).toEqual(["domain-artifact"]);
    expect(assessed.points).toBe(1);
  });
});
