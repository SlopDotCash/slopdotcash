// spec/ui/pagination.md, "Story: Move through pages without leaving the list"
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Pagination } from "../src/components/Pagination.tsx";

describe("pagination state", () => {
  it("shows nothing for a page state outside the pages that exist", () => {
    const show = (page: number, pages: number) => renderToString(<Pagination state={{ page, pages }} onSend={() => undefined} />);
    expect(show(Number.NaN, 5)).toBe("");
    expect(show(1, Number.POSITIVE_INFINITY)).toBe("");
    expect(show(0, 5)).toBe("");
    expect(show(6, 5)).toBe("");
    expect(show(2, 5)).toContain("2 / 5");
  });
});
