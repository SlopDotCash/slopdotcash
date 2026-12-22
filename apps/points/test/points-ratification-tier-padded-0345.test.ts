// spec/points/scoringPolicy.md, "A valid ratification takes precedence and a later assessment cannot replace it"
import { describe, expect, it } from "vitest";
import { checkRatificationContext, checkRatificationRecord, isMaintainerAssociation, tierThirds } from "../src/kernels/scoring/ratification.ts";

const record = {
  schemaVersion: "1",
  ruleVersion: "slop-score-v2",
  projectId: "alpha",
  pullRequestNodeId: "PR_node1",
  headSha: "a".repeat(40),
  workUnitId: "wu_abc123",
  tier: "micro",
  scoreThirds: 1,
  proposalReviewNodeIds: [],
  coRatifierNodeIds: [],
  reason: "a sufficiently long reason",
  supersedes: null,
};
const context = {
  projectId: "alpha",
  pullRequestNodeId: "PR_node1",
  headSha: "A".repeat(40),
  sourceNodeId: "src1",
  authorAssociation: "MEMBER",
  createdAt: "2026-12-01T00:00:00.000Z",
  updatedAt: "2026-12-01T00:00:00.000Z",
};

describe("ratification tier recording spelling", () => {
  it("names a padded ratification tier the same as an ordinary one", () => {
    expect(tierThirds(" Micro ")).toBe(1);
    expect(isMaintainerAssociation(" member ")).toBe(true);
    expect(checkRatificationRecord({ ...record, schemaVersion: " 1 ", ruleVersion: " Slop-Score-V2 ", tier: " Micro " }, true)).toBe("valid");
    expect(checkRatificationContext(record, { ...context, projectId: " Alpha ", pullRequestNodeId: " PR_node1 ", authorAssociation: " member " })).toBe("valid");
  });

  it("still names an ordinary ratification tier as before", () => {
    expect(tierThirds("micro")).toBe(1);
    expect(tierThirds("unknown")).toBe(0);
    expect(isMaintainerAssociation("NONE")).toBe(false);
    expect(checkRatificationRecord(record, true)).toBe("valid");
    expect(checkRatificationContext(record, context)).toBe("valid");
  });
});
