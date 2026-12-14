// spec/points/corrections.md, "Preparation is the plan: it captures the current predecessor and never appends an allocation"
import { describe, expect, it } from "vitest";
import { ambiguousPlans, connectedLabels } from "../src/corrections/apply/proofs.ts";

describe("correction proof counts", () => {
  it("returns no labels or plans for a count that is not a whole number", () => {
    expect(connectedLabels(2.5, [], [], 0)).toEqual([]);
    expect(connectedLabels(Number.NaN, [], [], 0)).toEqual([]);
    expect(connectedLabels(-1, [], [], 0)).toEqual([]);
    expect(connectedLabels(2, [0, 2], [0, 0], 1)).toEqual([]);
    expect(ambiguousPlans(2.5, [], [], [])).toEqual([]);
    expect(ambiguousPlans(Number.NaN, [], [], [])).toEqual([]);
    expect(connectedLabels(3, [0, 1], [0, 0], 1)).toEqual([0, 0, 2]);
    expect(ambiguousPlans(2, [], [], [])).toEqual([false, false]);
  });
});
