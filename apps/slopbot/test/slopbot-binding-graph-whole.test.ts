// spec/slopbot/workUnits.md, "A claim is one changed path in one commit and belongs to its first accepted carrier"
import { describe, expect, it } from "vitest";
import { commitRanks, retainedAncestors } from "../src/value/retained/binding.ts";

describe("retained claim graph", () => {
  it("binds no claim through a graph naming no whole vertex", () => {
    expect(retainedAncestors([[1], []], Number.NaN).complete).toBe(false);
    expect(retainedAncestors([[1], []], 0.5).complete).toBe(false);
    expect(retainedAncestors([[2], []], 0).complete).toBe(false);
    expect(retainedAncestors([[1], []], 0).complete).toBe(true);
    expect(commitRanks([[Number.NaN]]).acyclic).toBe(false);
    expect(commitRanks([[1.5], []]).acyclic).toBe(false);
    expect(commitRanks([[1], []]).acyclic).toBe(true);
  });
});
