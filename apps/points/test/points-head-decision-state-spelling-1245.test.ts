// spec/points/census.md, "Every retained item has a deterministic, fail-closed selection decision with all its reasons"
import { describe, expect, it } from "vitest";
import { headDecision, type HeadVote } from "../src/census/headDecision.ts";

const vote = (state: string, submittedAt = 1, reviewer = 1): HeadVote =>
  ({ reviewer, submittedAt, state: state as HeadVote["state"], atHead: true });

describe("head vote state spelling reading", () => {
  it("reads a GitHub-spelled review state as that state", () => {
    expect(headDecision([vote("ChangesRequested")])).toBe("ChangesRequested");
    expect(headDecision([vote("CHANGES_REQUESTED")])).toBe("ChangesRequested");
    expect(headDecision([vote("changes-requested")])).toBe("ChangesRequested");
    expect(headDecision([vote("APPROVED")])).toBe("Approved");
    expect(headDecision([vote(" approved ")])).toBe("Approved");
    expect(headDecision([vote("DISMISSED")])).toBe("None");
    expect(headDecision([vote("APPROVED", 1), vote("DISMISSED", 2)])).toBe("None");
    expect(headDecision([vote("unknown")])).toBe("None");
    expect(headDecision([])).toBe("None");
  });
});
