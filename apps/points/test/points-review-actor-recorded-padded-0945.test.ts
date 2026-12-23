// spec/points/reviews.md, "Qualification excludes bots, self-review, repeated comments, empty reviews, and post-merge reviews"
import { describe, expect, it } from "vitest";
import { isNonBotReviewActor, type PullFacts, type ReviewActor, type ReviewFacts, reviewExclusionReason, sameReviewActor } from "../src/kernels/scoring/reviewBody.ts";
const alice: ReviewActor = { id: "U_1", login: "alice", kind: "User" };
const reviewOf = (author: ReviewActor): ReviewFacts => ({
  author,
  state: "APPROVED",
  submittedAt: 1,
  body: "This change is correct and complete.",
  inlineCommentCount: 0,
});
const pull: PullFacts = { author: alice, mergedAt: 2, externalPrize: false };
describe("review actor recording spelling", () => {
  it("names a padded review actor the same as an ordinary one", () => {
    expect(sameReviewActor({ id: " U_1 ", login: "other", kind: "User" }, alice)).toBe(true);
    expect(sameReviewActor({ id: "U_2", login: " Alice ", kind: "User" }, alice)).toBe(true);
    expect(isNonBotReviewActor({ id: "U_3", login: "robot", kind: " bot " })).toBe(false);
    expect(reviewExclusionReason(reviewOf({ id: "U_2", login: " Alice ", kind: "User" }), pull)).toBe("self-review");
    expect(reviewExclusionReason(reviewOf({ id: "U_3", login: "robot", kind: " BOT " }), pull)).toBe("bot-reviewer");
  });
  it("still names an ordinary review actor as before", () => {
    expect(sameReviewActor(alice, alice)).toBe(true);
    expect(sameReviewActor({ id: "U_2", login: "bob", kind: "User" }, alice)).toBe(false);
    expect(isNonBotReviewActor(alice)).toBe(true);
    expect(isNonBotReviewActor(null)).toBe(false);
    expect(reviewExclusionReason(reviewOf({ id: "U_2", login: "bob", kind: "User" }), pull)).toBe("qualifies");
  });
});
