// spec/points/census.md, "Every retained item has a deterministic, fail-closed selection decision with all its reasons"
import { describe, expect, it } from "vitest";
import { headDecision } from "../src/census/headDecision.ts";

describe("headDecision", () => {
  it("a later vote at the same timestamp supersedes the earlier one", () => {
    expect(headDecision([
      { reviewer: 1, submittedAt: 1000, state: "Approved", atHead: true },
      { reviewer: 1, submittedAt: 1000, state: "Dismissed", atHead: true },
    ])).toBe("None");
    expect(headDecision([
      { reviewer: 1, submittedAt: 1000, state: "ChangesRequested", atHead: true },
      { reviewer: 1, submittedAt: 1000, state: "Approved", atHead: true },
    ])).toBe("Approved");
    expect(headDecision([
      { reviewer: 1, submittedAt: 1000, state: "Approved", atHead: true },
      { reviewer: 1, submittedAt: 1000, state: "ChangesRequested", atHead: true },
    ])).toBe("ChangesRequested");
  });

  it("another reviewer's vote at the same timestamp supersedes nothing", () => {
    expect(headDecision([
      { reviewer: 1, submittedAt: 1000, state: "Approved", atHead: true },
      { reviewer: 2, submittedAt: 1000, state: "Dismissed", atHead: true },
    ])).toBe("Approved");
  });
});
