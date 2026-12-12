// spec/points/census.md, "Every retained item has a deterministic, fail-closed selection decision with all its reasons"
import { describe, expect, it } from "vitest";
import { headDecision, superseded } from "../src/census/headDecision.ts";

const at = 1_700_000_000_000;

describe("points head decision same-instant tie", () => {
  it("a reviewer's later same-instant decision supersedes the earlier one", () => {
    const votes = [
      { reviewer: "alice", submittedAt: at, state: "ChangesRequested" as const, atHead: true },
      { reviewer: "alice", submittedAt: at, state: "Approved" as const, atHead: true },
    ];
    expect(superseded(votes, 0)).toBe(true);
    expect(superseded(votes, 1)).toBe(false);
    expect(headDecision(votes)).toBe("Approved");
  });

  it("keeps a later-instant decision superseding and other reviewers independent", () => {
    const votes = [
      { reviewer: "alice", submittedAt: at, state: "Approved" as const, atHead: true },
      { reviewer: "bob", submittedAt: at, state: "Approved" as const, atHead: true },
      { reviewer: "alice", submittedAt: at + 1, state: "ChangesRequested" as const, atHead: true },
    ];
    expect(superseded(votes, 0)).toBe(true);
    expect(superseded(votes, 1)).toBe(false);
    expect(headDecision(votes)).toBe("ChangesRequested");
  });
});
