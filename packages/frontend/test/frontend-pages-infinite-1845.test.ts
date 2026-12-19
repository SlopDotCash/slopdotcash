// spec/ui/pagination.md, "The page stays within the pages that exist"
import { describe, expect, it } from "vitest";
import { pageRows } from "../src/screens/points/pages.ts";

describe("pageRows", () => {
  it("shows no rows for a page or size that cannot exist instead of slicing from the end", () => {
    const rows = ["a", "b", "c"];
    expect(pageRows(rows, { page: 1, pages: 1 }, -1)).toEqual([]);
    expect(pageRows(rows, { page: 1, pages: 1 }, 0)).toEqual([]);
    expect(pageRows(rows, { page: Number.POSITIVE_INFINITY, pages: 1 }, 2)).toEqual([]);
    expect(pageRows(rows, { page: Number.NaN, pages: 1 }, 2)).toEqual([]);
    expect(pageRows(rows, { page: 2, pages: 2 }, 2)).toEqual(["c"]);
    expect(pageRows(rows, { page: 1, pages: 2 }, 2)).toEqual(["a", "b"]);
  });
});
