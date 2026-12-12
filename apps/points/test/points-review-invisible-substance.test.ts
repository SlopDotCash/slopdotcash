// spec/points/reviews.md, "A review is empty unless it is an approval or a change request with twenty substantive characters or an inline comment"
import { describe, expect, test } from "vitest";
import { type PullFacts, type ReviewFacts, reviewExclusionReason, substantiveLength } from "../src/kernels/scoring/reviewBody.ts";

const pullAuthor = { id: "U_pull_author", login: "pull-author", kind: "User" };
const reviewer = { id: "U_reviewer", login: "reviewer", kind: "User" };

function review(body: string): ReviewFacts {
  return { author: reviewer, state: "APPROVED", submittedAt: 1_700_000_000_000, body, inlineCommentCount: 0 };
}

const pull: PullFacts = { author: pullAuthor, mergedAt: 1_700_000_100_000, externalPrize: false };

describe(`substantiveLength (spec/points/reviews.md, "A review is empty unless it is an approval or a change request with twenty substantive characters or an inline comment")`, () => {
  test("invisible characters are not substantive characters", () => {
    expect(substantiveLength("\u200b".repeat(20))).toBe(0);
    expect(substantiveLength("\u202e".repeat(20))).toBe(0);
    expect(substantiveLength("\ue000".repeat(20))).toBe(0);
    expect(substantiveLength("\u2800".repeat(20))).toBe(0);
    expect(reviewExclusionReason(review("\u200b".repeat(20)), pull)).toBe("insufficient-substance");
  });

  test("visible text keeps its substantive length", () => {
    expect(substantiveLength("This change handles the empty case.")).toBe(35);
    expect(reviewExclusionReason(review("This change handles the empty case correctly."), pull)).toBe("qualifies");
  });
});
