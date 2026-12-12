// spec/points/reviews.md, "A review is empty unless it is an approval or a change request with twenty substantive characters or an inline comment"
import { describe, expect, test } from "vitest";
import { type PullFacts, type ReviewFacts, isExpandableReviewOpportunity } from "../src/kernels/scoring/reviewBody.ts";

const pullAuthor = { id: "U_pull_author", login: "pull-author", kind: "User" };
const reviewer = { id: "U_reviewer", login: "reviewer", kind: "User" };

function review(body: string): ReviewFacts {
  return { author: reviewer, state: "APPROVED", submittedAt: 1_700_000_000_000, body, inlineCommentCount: 0 };
}

function pull(externalPrize: boolean): PullFacts {
  return { author: pullAuthor, mergedAt: -1, externalPrize };
}

describe(`isExpandableReviewOpportunity (spec/points/reviews.md, "A review is empty unless it is an approval or a change request with twenty substantive characters or an inline comment")`, () => {
  test("hints that an empty decided review on an ordinary project still needs substance", () => {
    expect(isExpandableReviewOpportunity(review("LGTM"), pull(false))).toBe(true);
  });

  test("does not hint when the decided review already has substance", () => {
    expect(isExpandableReviewOpportunity(review("This change handles the empty case correctly."), pull(false))).toBe(false);
  });

  test("does not hint on an external-prize repository, whose reviews the value pool refuses after merge", () => {
    expect(isExpandableReviewOpportunity(review("LGTM"), pull(true))).toBe(false);
  });
});
