import { describe, expect, it } from "vitest";
import { headDecision } from "../src/census/headDecision.ts";
describe("cased head vote", () => {
  it("a cased approval at head still approves", () => {
    expect(headDecision([{ reviewer: 1, submittedAt: 1, state: " approved " as never, atHead: true }])).toBe("Approved");
    expect(headDecision([{ reviewer: 1, submittedAt: 1, state: "CHANGESREQUESTED" as never, atHead: true }])).toBe("ChangesRequested");
    expect(headDecision([{ reviewer: 1, submittedAt: 1, state: "Dismissed", atHead: true }])).toBe("None");
  });
});
