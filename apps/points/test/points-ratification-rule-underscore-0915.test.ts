import { describe, expect, it } from "vitest";
import { checkApproval, checkRatificationRecord } from "../src/kernels/scoring/ratification.ts";

const record = {
  schemaVersion: "1", ruleVersion: "slop_score_v2", projectId: "p1", pullRequestNodeId: "PR_123",
  headSha: "a".repeat(40), workUnitId: "wu_abc123", tier: "micro", scoreThirds: 1,
  proposalReviewNodeIds: [], coRatifierNodeIds: [], reason: "a sufficiently long reason", supersedes: null,
};

describe("a ratification rule recorded with underscores", () => {
  it("still checks as the current rule", () => {
    expect(checkRatificationRecord(record as never, true)).toBe("valid");
    expect(checkRatificationRecord({ ...record, ruleVersion: "Slop Score V2" } as never, true)).toBe("valid");
    expect(checkRatificationRecord({ ...record, ruleVersion: "slop_score_v3" } as never, true)).toBe("unsupported-version");
    const approval = {
      schemaVersion: " 1 ", ruleVersion: "slop_score_v2", projectId: "p1", pullRequestNodeId: "PR_123",
      headSha: "a".repeat(40), workUnitId: "wu_abc123", tier: "micro", decision: "Approve",
      reason: "a sufficiently long reason",
    };
    expect(checkApproval(approval as never, record as never)).toBe("valid");
    expect(checkApproval({ ...approval, decision: "reject" } as never, record as never)).toBe("invalid-header");
  });
});
