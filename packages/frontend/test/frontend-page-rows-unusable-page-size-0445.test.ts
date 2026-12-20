import { describe, expect, it } from "vitest";
import { pageRows } from "../src/screens/points/pages.ts";

describe("page rows with an unusable page or size", () => {
  it("stays on the first real page", () => {
    expect(pageRows([1, 2, 3], { page: 0, pages: 2 }, 2)).toEqual([1, 2]);
    expect(pageRows([1, 2, 3], { page: -1, pages: 2 }, 2)).toEqual([1, 2]);
    expect(pageRows([1, 2, 3], { page: Number.NaN, pages: 2 }, 2)).toEqual([1, 2]);
  });
  it("shows the rows when the size is unusable and slices normally otherwise", () => {
    expect(pageRows([1, 2, 3], { page: 1, pages: 1 }, 0)).toEqual([1, 2, 3]);
    expect(pageRows([1, 2, 3], { page: 2, pages: 2 }, 2)).toEqual([3]);
  });
});
