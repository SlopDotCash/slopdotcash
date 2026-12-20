// spec/points/census.md, "Every retained item has a deterministic, fail-closed selection decision with all its reasons"
import { describe, expect, it } from "vitest";
import { headDecision, type HeadVote } from "../src/census/headDecision.ts";

const vote = (state: HeadVote["state"], submittedAt = 10, reviewer = 1): HeadVote => ({ reviewer, submittedAt, state, atHead: true });

describe("head decision", () => {
  it("does not approve when the same reviewer dismissed at the same instant", () => {
    expect(headDecision([vote("Approved"), vote("Dismissed")])).toBe("None");
    expect(headDecision([vote("Dismissed"), vote("Approved")])).toBe("None");
  });

  it("keeps the other verdicts as before", () => {
    expect(headDecision([vote("Approved"), vote("Approved")])).toBe("Approved");
    expect(headDecision([vote("Approved"), vote("ChangesRequested")])).toBe("ChangesRequested");
    expect(headDecision([vote("Approved", 10), vote("Dismissed", 11)])).toBe("None");
    expect(headDecision([vote("Approved", 10, 1), vote("Dismissed", 10, 2)])).toBe("Approved");
  });
});
