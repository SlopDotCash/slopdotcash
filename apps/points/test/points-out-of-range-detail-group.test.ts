import { describe, expect, it } from "vitest";
import { selectDetailed } from "../src/collect/merged/detailSelection.ts";
describe("out of range detail group", () => {
  it("a merged group beyond the counted range still gets its detailed rows", () => {
    expect(selectDetailed([7, 7], [false, false], 2)).toEqual([true, true]);
    expect(selectDetailed([0, 0, 0, 0, 0, 0], [false, false, false, false, false, false], 1)).toEqual([true, true, true, true, true, false]);
    expect(selectDetailed([-1], [false], 1)).toEqual([false]);
  });
});
