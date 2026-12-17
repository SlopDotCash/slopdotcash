// spec/ui/pagination.md, "The page stays within the pages that exist"
import { describe, expect, it } from "vitest";
import { pageRows } from "../src/screens/points/pages.ts";

describe("page rows", () => {
  it("a stale page past the last page shows the last page, not nothing", () => {
    expect(pageRows([1, 2, 3, 4], { page: 99, pages: 2 }, 2)).toEqual([3, 4]);
    expect(pageRows([1, 2, 3, 4], { page: 0, pages: 2 }, 2)).toEqual([1, 2]);
    expect(pageRows([1, 2, 3, 4], { page: 1, pages: 2 }, 2)).toEqual([1, 2]);
  });
});
