// spec/points/census.md, "Every retained item has a deterministic, fail-closed selection decision with all its reasons"
import { describe, expect, it } from "vitest";
import { isBlockedLabel, isIssueClaimLabel, isReviewClaimLabel } from "../src/kernels/scoring/selection.ts";

describe("namespaced label words", () => {
  it("reads every claim word behind a namespace that the bare form accepts", () => {
    expect(isIssueClaimLabel("working")).toBe(true);
    expect(isIssueClaimLabel("status: working")).toBe(true);
    expect(isIssueClaimLabel("status: claimed")).toBe(true);
    expect(isReviewClaimLabel("review-in-progress")).toBe(true);
    expect(isReviewClaimLabel("review: in-progress")).toBe(true);
    expect(isReviewClaimLabel("review: claimed")).toBe(true);
  });

  it("reads do-not-merge behind a status namespace like the bare form", () => {
    expect(isBlockedLabel("do-not-merge")).toBe(true);
    expect(isBlockedLabel("status: do-not-merge")).toBe(true);
    expect(isBlockedLabel("status/blocked")).toBe(true);
  });

  it("keeps unrelated namespaced words unmatched", () => {
    expect(isIssueClaimLabel("status: idle")).toBe(false);
    expect(isReviewClaimLabel("review: idle")).toBe(false);
    expect(isBlockedLabel("status: merge")).toBe(false);
  });
});
