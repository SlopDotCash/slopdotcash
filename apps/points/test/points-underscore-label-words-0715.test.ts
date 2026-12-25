// spec/points/census.md, "Every retained item has a deterministic, fail-closed selection decision with all its reasons"
import { describe, expect, it } from "vitest";
import { isBlockedLabel, isIssueClaimLabel, isReviewClaimLabel } from "../src/kernels/scoring/selection.ts";

describe("hyphenated labels written with underscores", () => {
  it("reads underscore spellings like the hyphenated ones", () => {
    expect(isIssueClaimLabel("in-progress")).toBe(true);
    expect(isIssueClaimLabel("in_progress")).toBe(true);
    expect(isIssueClaimLabel("status: in_progress")).toBe(true);
    expect(isReviewClaimLabel("review_claimed")).toBe(true);
    expect(isBlockedLabel("do_not_merge")).toBe(true);
    expect(isBlockedLabel("needs_human_review")).toBe(true);
  });

  it("keeps malformed underscore forms unmatched", () => {
    expect(isIssueClaimLabel("in__progress")).toBe(false);
    expect(isBlockedLabel("do_not_merged")).toBe(false);
    expect(isBlockedLabel("unblocked")).toBe(false);
  });
});
