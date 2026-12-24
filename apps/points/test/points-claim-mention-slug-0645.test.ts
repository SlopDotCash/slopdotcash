// spec/points/census.md, "Every retained item has a deterministic, fail-closed selection decision with all its reasons"
import { describe, expect, it } from "vitest";
import { isIssueClaimLabel, isReviewClaimLabel } from "../src/kernels/scoring/selection.ts";

describe("claim labels naming an @mention", () => {
  it("reads a claim whose slug is an @mention", () => {
    expect(isIssueClaimLabel("claimed: alice")).toBe(true);
    expect(isIssueClaimLabel("claimed: @alice")).toBe(true);
    expect(isReviewClaimLabel("review-claimed: @alice")).toBe(true);
  });

  it("keeps malformed mentions unclaimed", () => {
    expect(isIssueClaimLabel("claimed: @")).toBe(false);
    expect(isIssueClaimLabel("claimed: @@alice")).toBe(false);
    expect(isIssueClaimLabel("claimed: @-alice")).toBe(false);
    expect(isIssueClaimLabel("claimed: @alice bob")).toBe(false);
  });
});
