// spec/points/reviews.md, "A review is empty unless it is an approval or a change request with twenty substantive characters or an inline comment"
import { describe, expect, test } from "vitest";
import { type PullFacts, type ReviewFacts, reviewExclusionReason, substantiveLength } from "../src/kernels/scoring/reviewBody.ts";

const pullAuthor = { id: "U_pull_author", login: "pull-author", kind: "User" };
const reviewer = { id: "U_reviewer", login: "reviewer", kind: "User" };

function approval(body: string): ReviewFacts {
  return { author: reviewer, state: "APPROVED", submittedAt: 1_700_000_000_000, body, inlineCommentCount: 0 };
}

const mergedPull: PullFacts = { author: pullAuthor, mergedAt: 1_700_000_100_000, externalPrize: false };

describe(`substantiveLength (spec/points/reviews.md, "A review is empty unless it is an approval or a change request with twenty substantive characters or an inline comment")`, () => {
  test("does not count a run of spaces between two words as substance", () => {
    expect(substantiveLength("ok" + " ".repeat(30) + "x")).toBe(4);
    expect(reviewExclusionReason(approval("ok" + " ".repeat(30) + "x"), mergedPull)).toBe("insufficient-substance");
  });

  test("does not count tab, newline, non-breaking or ideographic space runs as substance", () => {
    expect(substantiveLength("fix" + "\t".repeat(25) + "it")).toBe(6);
    expect(substantiveLength("nice" + "\n".repeat(24) + "work")).toBe(9);
    expect(substantiveLength("ok" + "\u00A0".repeat(30) + "x")).toBe(4);
    expect(substantiveLength("ok" + "\u3000".repeat(30) + "x")).toBe(4);
  });

  test("does not count spaces left behind by stripped markup as substance", () => {
    expect(substantiveLength("ok" + " -".repeat(20) + " x")).toBe(4);
    expect(reviewExclusionReason(approval("ok" + " -".repeat(20) + " x"), mergedPull)).toBe("insufficient-substance");
  });

  test("keeps the length of ordinary prose, counting one separator between words", () => {
    expect(substantiveLength("This change handles the empty case correctly.")).toBe(45);
    expect(reviewExclusionReason(approval("This change handles the empty case correctly."), mergedPull)).toBe("qualifies");
    expect(substantiveLength("Looks correct.  The edge case is covered well.")).toBe(45);
    expect(reviewExclusionReason(approval("Looks correct.  The edge case is covered well."), mergedPull)).toBe("qualifies");
  });

  test("still measures short and comment-only bodies below the minimum", () => {
    expect(substantiveLength("LGTM")).toBe(4);
    expect(substantiveLength("<!-- " + "x".repeat(40) + " -->")).toBe(0);
    expect(reviewExclusionReason(approval("LGTM"), mergedPull)).toBe("insufficient-substance");
  });
});
