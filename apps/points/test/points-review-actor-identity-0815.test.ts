// spec/points/reviews.md, "Qualification excludes bots, self-review, repeated comments, empty reviews, and post-merge reviews"
import { describe, expect, it } from "vitest";
import { isNonBotReviewActor, sameReviewActor } from "../src/kernels/scoring/reviewBody.ts";

describe("review actor identity", () => {
  it("an empty id or login names nobody", () => {
    expect(sameReviewActor(
      { id: "", login: "alice", kind: "User" },
      { id: "", login: "bob", kind: "User" },
    )).toBe(false);
    expect(sameReviewActor(
      { id: "1", login: "", kind: "User" },
      { id: "2", login: "", kind: "User" },
    )).toBe(false);
    expect(sameReviewActor(
      { id: "1", login: "alice", kind: "User" },
      { id: "2", login: "ALICE", kind: "User" },
    )).toBe(true);
    expect(sameReviewActor(
      { id: "1", login: "alice", kind: "User" },
      { id: "1", login: "renamed", kind: "User" },
    )).toBe(true);
  });

  it("the bot kind is a bot however it is cased or padded", () => {
    for (const kind of ["Bot", "bot", "BOT", " Bot "]) {
      expect(isNonBotReviewActor({ id: "1", login: "ci", kind })).toBe(false);
    }
    expect(isNonBotReviewActor({ id: "1", login: "alice", kind: "User" })).toBe(true);
    expect(isNonBotReviewActor(null)).toBe(false);
  });
});
