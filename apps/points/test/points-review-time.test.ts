// spec/points/reviews.md, "Qualification excludes bots, self-review, repeated comments, empty reviews, and post-merge reviews"
import { describe, expect, it } from "vitest";
import { isExpandableReviewOpportunity, reviewExclusionReason } from "../src/kernels/scoring/reviewBody.ts";

const reviewer = { id: "1", login: "reviewer", kind: "User" };
const author = { id: "2", login: "author", kind: "User" };
const review = { author: reviewer, state: "APPROVED" as const, submittedAt: 10, body: "This change looks correct and complete to me.", inlineCommentCount: 0 };
const pull = { author, mergedAt: 1000, externalPrize: false };

describe("review times", () => {
  it("refuses a review whose times name no instant", () => {
    expect(reviewExclusionReason({ ...review, submittedAt: Number.NaN }, pull)).toBe("missing-submission-time");
    expect(reviewExclusionReason({ ...review, submittedAt: Number.POSITIVE_INFINITY }, pull)).toBe("missing-submission-time");
    expect(reviewExclusionReason(review, { ...pull, mergedAt: Number.NaN })).toBe("unmerged-pull-request");
    expect(reviewExclusionReason(review, pull)).toBe("qualifies");
    expect(isExpandableReviewOpportunity({ ...review, submittedAt: Number.NaN }, { ...pull, mergedAt: -1 })).toBe(false);
  });
});
