import { describe, expect, it } from "vitest";
import { sameReviewActor } from "../src/kernels/scoring/reviewBody.ts";
describe("review actor", () => {
  it("blank actors are not the same actor", () => {
    expect(sameReviewActor({ id: "", login: "", kind: "User" }, { id: "", login: "", kind: "User" })).toBe(false);
    expect(sameReviewActor({ id: " ", login: " ", kind: "User" }, { id: " ", login: " ", kind: "User" })).toBe(false);
  });
  it("a named actor still matches itself", () => {
    expect(sameReviewActor({ id: "U_1", login: "alice", kind: "User" }, { id: "U_2", login: "ALICE", kind: "User" })).toBe(true);
    expect(sameReviewActor({ id: "U_1", login: "alice", kind: "User" }, { id: "U_1", login: "bob", kind: "User" })).toBe(true);
  });
});
