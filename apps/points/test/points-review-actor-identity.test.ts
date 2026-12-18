// spec/points/reviews.md, "Qualification excludes bots, self-review, repeated comments, empty reviews, and post-merge reviews"
import { describe, expect, it } from "vitest";
import { reviewExclusionReason, sameReviewActor } from "../src/kernels/scoring/reviewBody.ts";

describe("sameReviewActor identity", () => {
  it("does not treat two blank identities as the same actor", () => {
    expect(sameReviewActor({ id: "", login: "", kind: "User" }, { id: "", login: "", kind: "User" })).toBe(false);
    expect(sameReviewActor({ id: "1", login: "alice", kind: "User" }, { id: "1", login: "bob", kind: "User" })).toBe(true);
    expect(sameReviewActor({ id: "1", login: "Alice", kind: "User" }, { id: "2", login: "alice", kind: "User" })).toBe(true);
  });

  it("a blank reviewer or pull author is missing, never qualifying", () => {
    const blank = { id: "", login: "", kind: "User" };
    const named = { id: "1", login: "alice", kind: "User" };
    const review = (author: typeof blank) => ({
      author,
      state: "APPROVED" as const,
      submittedAt: 1,
      body: "a substantive approval body here",
      inlineCommentCount: 0,
    });
    const pull = (author: typeof blank) => ({ author, mergedAt: 2, externalPrize: false });
    expect(reviewExclusionReason(review(blank), pull(blank))).toBe("missing-reviewer");
    expect(reviewExclusionReason(review(named), pull(blank))).toBe("missing-pull-request-author");
  });
});
