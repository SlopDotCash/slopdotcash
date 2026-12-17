// spec/ui/pagination.md, "The page stays within the pages that exist"
import { describe, expect, it } from "vitest";
import { pageCount, pageRows } from "../src/screens/points/pages.ts";

describe("points pagination bounds", () => {
  it("never resizes to an infinite or NaN page total", () => {
    expect(pageCount(10, 0)).toBe(10);
    expect(pageCount(10, -5)).toBe(10);
    expect(pageCount(10, Number.NaN)).toBe(10);
    expect(pageCount(Number.POSITIVE_INFINITY, 24)).toBeUndefined();
    expect(pageCount(Number.NaN, 24)).toBeUndefined();
    expect(pageCount(undefined, 24)).toBeUndefined();
    expect(pageCount(0, 24)).toBe(1);
    expect(pageCount(49, 24)).toBe(3);
  });

  it("keeps rows on a page that exists for a broken size or page", () => {
    const rows = ["a", "b", "c"];
    expect(pageRows(rows, { page: 1, pages: 1 }, 0)).toEqual(["a"]);
    expect(pageRows(rows, { page: Number.POSITIVE_INFINITY, pages: 1 }, 2)).toEqual(["a", "b"]);
    expect(pageRows(rows, { page: 2, pages: 2 }, 2)).toEqual(["c"]);
  });
});
