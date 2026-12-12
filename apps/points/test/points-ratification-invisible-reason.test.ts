// spec/points/scoringPolicy.md, "A valid ratification takes precedence and a later assessment cannot replace it"
import { describe, expect, test } from "vitest";
import { type RatificationRecord, checkRatificationRecord, validReason } from "../src/kernels/scoring/ratification.ts";

const citation = 'spec/points/scoringPolicy.md, "A valid ratification takes precedence and a later assessment cannot replace it"';

const record: RatificationRecord = {
  schemaVersion: "1",
  ruleVersion: "slop-score-v2",
  projectId: "alpha",
  pullRequestNodeId: "PR_1234",
  headSha: "a".repeat(40),
  workUnitId: "wu_alpha-1",
  tier: "micro",
  scoreThirds: 1,
  proposalReviewNodeIds: [],
  coRatifierNodeIds: [],
  reason: "\u200b".repeat(12),
  supersedes: null,
};

describe(`ratification reason (${citation})`, () => {
  test("an invisible or blank reason is not a reason", () => {
    expect(validReason("\u200b".repeat(12))).toBe(false);
    expect(validReason(" ".repeat(12))).toBe(false);
    expect(checkRatificationRecord(record, true)).toBe("invalid-reason");
  });

  test("a visible reason still validates", () => {
    expect(validReason("This work is exceptional and verified.")).toBe(true);
    expect(checkRatificationRecord({ ...record, reason: "This work is exceptional and verified." }, true)).toBe("valid");
  });
});
