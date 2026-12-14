// spec/points/census.md, "A live collection spends at most 9,900 GraphQL cost points per rate-limit window, keeps a 100-point reserve and recollects a changed review census once within the same budget"
import { describe, expect, it } from "vitest";
import { selectDetailed } from "../src/collect/merged/detailSelection.ts";

describe("selectDetailed", () => {
  it("details the first five of a group", () => {
    expect(selectDetailed([0, 0, 0, 0, 0, 0], [false, false, false, false, false, false], 1))
      .toEqual([true, true, true, true, true, false]);
  });

  it("does not drop every detail for a non-finite or short group count", () => {
    expect(selectDetailed([0, 0, 0], [false, false, false], Number.NaN)).toEqual([true, true, true]);
    expect(selectDetailed([5, 5], [false, false], 1)).toEqual([true, true]);
    expect(selectDetailed([0], [false], Number.POSITIVE_INFINITY)).toEqual([true]);
  });
});
