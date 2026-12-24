// spec/points/census.md, "Every retained item has a deterministic, fail-closed selection decision with all its reasons"
import { describe, expect, it } from "vitest";
import { isIssueClaimLabel, isReviewClaimLabel } from "../src/kernels/scoring/selection.ts";

describe("claim labels", () => {
  it("reads a claim word behind a slash namespace like the colon form", () => {
    expect(isIssueClaimLabel("status: claimed")).toBe(true);
    expect(isIssueClaimLabel("status/claimed")).toBe(true);
    expect(isIssueClaimLabel("status / in-progress")).toBe(true);
    expect(isReviewClaimLabel("review: claimed")).toBe(true);
    expect(isReviewClaimLabel("review/claimed")).toBe(true);
  });

  it("keeps non-claim namespace values unclaimed", () => {
    expect(isIssueClaimLabel("status/ready")).toBe(false);
    expect(isIssueClaimLabel("status/claimed-ish")).toBe(false);
    expect(isReviewClaimLabel("review/ready")).toBe(false);
    expect(isIssueClaimLabel("bug")).toBe(false);
  });
});
