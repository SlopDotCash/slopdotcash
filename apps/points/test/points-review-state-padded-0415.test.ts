// spec/points/reviews.md, "Qualification excludes bots, self-review, repeated comments, empty reviews, and post-merge reviews"
import { describe, expect, it } from "vitest";
import { isExpandableReviewOpportunity, reviewDecision, reviewExclusionReason } from "../src/kernels/scoring/reviewBody.ts";

const pull = { author: { id: "2", login: "beta", kind: "User" }, mergedAt: 2, externalPrize: false };
const review = (author: object, state: string) => ({
  author, state, submittedAt: 1, body: "x".repeat(25), inlineCommentCount: 0,
}) as never;

describe("review state recording spelling", () => {
  it("names a padded review state the same as an ordinary one", () => {
    expect(reviewDecision(" approved " as never)).toBe("ApprovedDecision");
    expect(reviewExclusionReason(review({ id: " 1 ", login: " Alpha ", kind: " User " }, " Approved "), pull)).toBe("qualifies");
    expect(reviewExclusionReason(review({ id: "1", login: "alpha", kind: " Bot " }, "APPROVED"), pull)).toBe("bot-reviewer");
    expect(reviewExclusionReason(review({ id: " 2 ", login: " BETA ", kind: "User" }, "APPROVED"), pull)).toBe("self-review");
    expect(isExpandableReviewOpportunity(
      { author: { id: "1", login: "alpha", kind: "User" }, state: " Approved ", submittedAt: 1, body: "", inlineCommentCount: 0 } as never,
      { ...pull, mergedAt: -1 },
    )).toBe(true);
  });

  it("still names an ordinary review state as before", () => {
    expect(reviewDecision("APPROVED")).toBe("ApprovedDecision");
    expect(reviewDecision("PENDING")).toBe("PendingReview");
    expect(reviewExclusionReason(review({ id: "1", login: "alpha", kind: "User" }, "APPROVED"), pull)).toBe("qualifies");
    expect(reviewExclusionReason(review({ id: "1", login: "alpha", kind: "Bot" }, "APPROVED"), pull)).toBe("bot-reviewer");
  });
});
