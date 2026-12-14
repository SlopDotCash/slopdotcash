import { describe, expect, it } from "vitest";
import { distinctNodeIds } from "../src/kernels/scoring/ratification.ts";

describe("distinctNodeIds", () => {
  it('refuses an unmeasurable limit instead of letting every list under it (spec/points/scoringPolicy.md, "A valid ratification takes precedence and a later assessment cannot replace it")', () => {
    const ids = ["MDQ6VXNlcjE=", "MDQ6VXNlcjI="];
    expect(distinctNodeIds(ids, Number.NaN)).toBe(false);
    expect(distinctNodeIds(ids, Number.POSITIVE_INFINITY)).toBe(false);
    expect(distinctNodeIds(ids, 1.5)).toBe(false);
    expect(distinctNodeIds(ids, -1)).toBe(false);
    expect(distinctNodeIds(ids, 2)).toBe(true);
    expect(distinctNodeIds(ids, 1)).toBe(false);
  });
});
