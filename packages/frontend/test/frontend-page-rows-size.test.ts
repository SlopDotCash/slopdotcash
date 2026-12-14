// spec/ui/pagination.md, "The page stays within the pages that exist"
import { describe, expect, it } from "vitest";
import { pageRows } from "../src/screens/points/pages.ts";

describe("pageRows", () => {
  it("slices the requested page", () => {
    expect(pageRows([1, 2, 3, 4, 5], { page: 2, pages: 3 }, 2)).toEqual([3, 4]);
    expect(pageRows([1, 2, 3], { page: 1, pages: 1 }, 10)).toEqual([1, 2, 3]);
  });

  it("shows no rows for a page size that cannot page", () => {
    expect(pageRows([1, 2, 3, 4], { page: 1, pages: 1 }, 0)).toEqual([]);
    expect(pageRows([1, 2, 3, 4], { page: 1, pages: 1 }, -2)).toEqual([]);
    expect(pageRows([1, 2, 3, 4], { page: 2, pages: 2 }, Number.NaN)).toEqual([]);
    expect(pageRows([1, 2, 3, 4], { page: 1, pages: 1 }, 1.5)).toEqual([]);
  });
});
