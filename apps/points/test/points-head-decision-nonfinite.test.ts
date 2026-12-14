// spec/points/census.md, "Every retained item has a deterministic, fail-closed selection decision with all its reasons"
import { describe, expect, it } from "vitest";
import { headDecision } from "../src/census/headDecision.ts";

describe("head decision vote times", () => {
  it("does not count a vote without a finite submission time", () => {
    expect(headDecision([{ reviewer: 1, submittedAt: Number.NaN, state: "Approved", atHead: true }])).toBe("None");
    expect(
      headDecision([
        { reviewer: 1, submittedAt: 100, state: "ChangesRequested", atHead: true },
        { reviewer: 1, submittedAt: Number.NaN, state: "Approved", atHead: true },
      ]),
    ).toBe("ChangesRequested");
    expect(
      headDecision([
        { reviewer: 1, submittedAt: Number.POSITIVE_INFINITY, state: "ChangesRequested", atHead: true },
        { reviewer: 1, submittedAt: 200, state: "Approved", atHead: true },
      ]),
    ).toBe("Approved");
    expect(
      headDecision([
        { reviewer: 1, submittedAt: 100, state: "ChangesRequested", atHead: true },
        { reviewer: 1, submittedAt: 200, state: "Approved", atHead: true },
      ]),
    ).toBe("Approved");
  });
});
