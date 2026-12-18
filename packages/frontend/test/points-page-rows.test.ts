// spec/ui/pagination.md, "The page stays within the pages that exist"
import { describe, expect, it } from "vitest";
import { pageRows } from "../src/screens/points/pages.ts";

describe("points page rows", () => {
  const rows = [1, 2, 3, 4, 5];

  it("an unusable page size shows no rows, not rows counted from the end", () => {
    expect(pageRows(rows, { page: 1, pages: 3 }, -2)).toEqual([]);
    expect(pageRows(rows, { page: 2, pages: 3 }, 0.5)).toEqual([]);
    expect(pageRows(rows, { page: 1, pages: 3 }, 0)).toEqual([]);
    expect(pageRows(rows, { page: 1, pages: 3 }, Number.NaN)).toEqual([]);
  });

  it("a usable page still slices exactly that page", () => {
    expect(pageRows(rows, { page: 2, pages: 3 }, 2)).toEqual([3, 4]);
    expect(pageRows(rows, { page: 3, pages: 3 }, 2)).toEqual([5]);
  });
});
