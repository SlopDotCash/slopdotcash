// spec/ui/pagination.md, "The page stays within the pages that exist"
import { describe, expect, it } from "vitest";
import { pageRows } from "../src/screens/points/pages.ts";

const rows = ["a", "b", "c", "d", "e"];

describe("pageRows bounds", () => {
  it("shows nothing for a page outside the pages that exist", () => {
    expect(pageRows(rows, { page: -1, pages: 3 }, 2)).toEqual([]);
    expect(pageRows(rows, { page: 0, pages: 3 }, 2)).toEqual([]);
    expect(pageRows(rows, { page: 4, pages: 3 }, 2)).toEqual([]);
    expect(pageRows(rows, { page: 1.5, pages: 3 }, 2)).toEqual([]);
    expect(pageRows(rows, { page: 1, pages: 3 }, 0)).toEqual([]);
    expect(pageRows(rows, { page: 1, pages: 3 }, -2)).toEqual([]);
  });
  it("still shows the rows of a real page", () => {
    expect(pageRows(rows, { page: 1, pages: 3 }, 2)).toEqual(["a", "b"]);
    expect(pageRows(rows, { page: 3, pages: 3 }, 2)).toEqual(["e"]);
  });
});
