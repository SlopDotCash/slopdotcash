// spec/slopbot/workUnits.md, "A claim is one changed path in one commit and belongs to its first accepted carrier"
import { describe, expect, it } from "vitest";
import { retainedAncestors } from "../src/value/retained/binding.ts";
describe("ancestor start whole", () => {
  it("a fractional start sees no vertex", () => {
    const read = retainedAncestors([[1], []], 0.5);
    expect(read.seen).toEqual([false, false]);
    expect(read.complete).toBe(true);
  });
  it("a whole start still walks its ancestors", () => {
    const read = retainedAncestors([[1], []], 0);
    expect(read.seen).toEqual([true, true]);
    expect(read.depth).toEqual([0, 1]);
    expect(retainedAncestors([[1], []], -1).seen).toEqual([false, false]);
  });
});
