// spec/points/reviews.md, "Qualification excludes bots, self-review, repeated comments, empty reviews, and post-merge reviews"
import { describe, expect, test } from "vitest";
import {
  type PullFacts,
  type ReviewActor,
  type ReviewFacts,
  isExpandableReviewOpportunity,
  isNonBotReviewActor,
  reviewExclusionReason,
} from "../src/kernels/scoring/reviewBody.ts";

const author: ReviewActor = { id: "U_author", login: "bariprime53", kind: "User" };
const reviewer: ReviewActor = { id: "U_reviewer", login: "reviewer", kind: "User" };

function review(actor: ReviewActor): ReviewFacts {
  return {
    author: actor,
    state: "APPROVED",
    submittedAt: 1_700_000_000_000,
    body: "This change handles the empty case correctly and the tests pin it.",
    inlineCommentCount: 0,
  };
}

function pull(pullAuthor: ReviewActor): PullFacts {
  return { author: pullAuthor, mergedAt: 1_700_000_100_000, externalPrize: false };
}

describe("a bot review recorded in another case is still a bot review", () => {
  test.each(["bot", "BOT", " Bot ", "bOt"])(
    "reviewer kind %j is excluded as a bot reviewer",
    (kind) => {
      const bot = { ...reviewer, kind };
      expect(reviewExclusionReason(review(bot), pull(author))).toBe("bot-reviewer");
      expect(isNonBotReviewActor(bot)).toBe(false);
    },
  );

  test.each(["bot", " Bot "])(
    "pull request author kind %j is excluded as a bot author",
    (kind) => {
      expect(reviewExclusionReason(review(reviewer), pull({ ...author, kind })))
        .toBe("bot-pull-request-author");
    },
  );

  test("a padded self-review login with a different id is still a self-review", () => {
    const self = { id: "U_other_record", login: " Bariprime53 ", kind: "User" };
    expect(reviewExclusionReason(review(self), pull(author))).toBe("self-review");
  });

  test("an empty review from a lowercase bot is not an expandable opportunity", () => {
    const empty = { ...review({ ...reviewer, kind: "bot" }), body: "LGTM" };
    expect(isExpandableReviewOpportunity(empty, { ...pull(author), mergedAt: -1 }))
      .toBe(false);
  });

  test("a human reviewer still qualifies and a foreign kind is not a bot", () => {
    expect(reviewExclusionReason(review(reviewer), pull(author))).toBe("qualifies");
    expect(isNonBotReviewActor(reviewer)).toBe(true);
    expect(reviewExclusionReason(review({ ...reviewer, kind: "Organization" }), pull(author)))
      .toBe("qualifies");
    expect(reviewExclusionReason(review({ ...reviewer, kind: "BotUser" }), pull(author)))
      .toBe("qualifies");
  });
});
