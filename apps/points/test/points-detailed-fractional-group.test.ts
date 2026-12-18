// spec/points/census.md, "A live collection spends at most 9,900 GraphQL cost points per rate-limit window, keeps a 100-point reserve and recollects a changed review census once within the same budget"
import { describe, expect, it } from "vitest";
import { selectDetailed } from "../src/collect/merged/detailSelection.ts";

describe("selectDetailed group counting", () => {
  it("counts a fractional group toward the five detailed pulls instead of selecting none of them", () => {
    expect(selectDetailed([0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5], [false, false, false, false, false, false, false], 1))
      .toEqual([true, true, true, true, true, false, false]);
    expect(selectDetailed([0, 0, 0], [false, false, false], 1)).toEqual([true, true, true]);
  });
});
