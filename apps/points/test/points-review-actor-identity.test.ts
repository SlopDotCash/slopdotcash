// spec/points/reviews.md, "Qualification excludes bots, self-review, repeated comments, empty reviews, and post-merge reviews"
import { describe, expect, it } from "vitest";
import { sameReviewActor } from "../src/kernels/scoring/reviewBody.ts";

describe("sameReviewActor identity", () => {
  it("does not treat two blank identities as the same actor", () => {
    expect(sameReviewActor({ id: "", login: "", kind: "User" }, { id: "", login: "", kind: "User" })).toBe(false);
    expect(sameReviewActor({ id: "1", login: "alice", kind: "User" }, { id: "1", login: "bob", kind: "User" })).toBe(true);
    expect(sameReviewActor({ id: "1", login: "Alice", kind: "User" }, { id: "2", login: "alice", kind: "User" })).toBe(true);
  });
});
