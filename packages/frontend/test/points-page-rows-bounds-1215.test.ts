// spec/ui/pagination.md, "The page stays within the pages that exist"
import { describe, expect, it } from "vitest";
import { pageRows } from "../src/screens/points/pages.ts";

describe("pageRows bounds", () => {
  it("slices the requested page as before", () => {
    expect(pageRows(["a", "b", "c", "d"], { page: 2, pages: 2 }, 2)).toEqual(["c", "d"]);
  });

  it("an unusable size or page still shows the first row instead of nothing or a tail slice", () => {
    expect(pageRows(["a", "b", "c"], { page: 1, pages: 1 }, 0)).toEqual(["a"]);
    expect(pageRows(["a", "b", "c"], { page: 1, pages: 1 }, Number.NaN)).toEqual(["a"]);
    expect(pageRows(["a", "b", "c"], { page: 0, pages: 1 }, 2)).toEqual(["a", "b"]);
    expect(pageRows(["a", "b", "c"], { page: Number.POSITIVE_INFINITY, pages: 1 }, 2)).toEqual(["a", "b"]);
  });
});
