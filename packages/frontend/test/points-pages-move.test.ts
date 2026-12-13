// spec/ui/pagination.md, "The page stays within the pages that exist"
import { describe, expect, it } from "vitest";
import { movedPage } from "../src/screens/points/pages.ts";

describe("reporting a page move", () => {
  it("reports the next page only where there is somewhere to go", () => {
    expect(movedPage({ page: 1, pages: 3 }, { type: "forward" })).toBe(2);
    expect(movedPage({ page: 3, pages: 3 }, { type: "forward" })).toBeUndefined();
    expect(movedPage({ page: 3, pages: 3 }, { type: "back" })).toBe(2);
    expect(movedPage({ page: 1, pages: 3 }, { type: "back" })).toBeUndefined();
    expect(movedPage({ page: 1, pages: 1 }, { type: "forward" })).toBeUndefined();
    expect(movedPage({ page: 1, pages: 1 }, { type: "back" })).toBeUndefined();
  });
});
