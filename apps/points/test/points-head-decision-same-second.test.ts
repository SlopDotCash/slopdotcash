import { describe, expect, it } from "vitest";
import { headDecision, type HeadVote } from "../src/census/headDecision.ts";

const at = Date.parse("2026-12-26T01:00:00Z");
const vote = (state: HeadVote["state"], submittedAt = at, reviewer = 1): HeadVote => ({ reviewer, submittedAt, state, atHead: true });

describe("head decision same-second reviews", () => {
  it("lets the later-ingested review supersede an earlier one in the same second", () => {
    expect(headDecision([vote("ChangesRequested"), vote("Approved")])).toBe("Approved");
    expect(headDecision([vote("Approved"), vote("ChangesRequested")])).toBe("ChangesRequested");
    expect(headDecision([vote("ChangesRequested"), vote("Dismissed")])).toBe("None");
  });

  it("keeps timestamp order across seconds and reviewers independent", () => {
    expect(headDecision([vote("Approved", at + 1000), vote("ChangesRequested", at)])).toBe("Approved");
    expect(headDecision([vote("ChangesRequested", at, 1), vote("Approved", at, 2)])).toBe("ChangesRequested");
  });
});
