// spec/points/reviews.md, "Qualification excludes bots, self-review, repeated comments, empty reviews, and post-merge reviews"
import { describe, expect, it } from "vitest";
import { isExpandableReviewOpportunity, reviewExclusionReason, type PullFacts, type ReviewFacts } from "../src/kernels/scoring/reviewBody.ts";

const review: ReviewFacts = {
  author: { id: "2", login: "reviewer", kind: "User" },
  state: "APPROVED",
  submittedAt: 10,
  body: "x".repeat(30),
  inlineCommentCount: 0,
};
const pull: PullFacts = { author: { id: "1", login: "author", kind: "User" }, mergedAt: 1000, externalPrize: false };

describe("review times", () => {
  it("does not qualify a review whose submission or merge time is not a finite instant", () => {
    expect(reviewExclusionReason({ ...review, submittedAt: Number.NaN }, pull)).toBe("missing-submission-time");
    expect(reviewExclusionReason({ ...review, submittedAt: Number.POSITIVE_INFINITY }, pull)).toBe("missing-submission-time");
    expect(reviewExclusionReason(review, { ...pull, mergedAt: Number.NaN })).toBe("unmerged-pull-request");
    expect(reviewExclusionReason(review, pull)).toBe("qualifies");
  });

  it("does not expand an empty review with an unknown time", () => {
    const empty = { ...review, body: "" };
    expect(isExpandableReviewOpportunity({ ...empty, submittedAt: Number.NaN }, { ...pull, mergedAt: -1 })).toBe(false);
    expect(isExpandableReviewOpportunity(empty, { ...pull, mergedAt: Number.NaN })).toBe(false);
    expect(isExpandableReviewOpportunity(empty, { ...pull, mergedAt: -1 })).toBe(true);
  });
});
