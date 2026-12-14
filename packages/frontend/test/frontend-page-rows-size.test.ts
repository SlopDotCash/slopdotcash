// @vitest-environment happy-dom
// spec/ui/pagination.md, "The page stays within the pages that exist"
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it } from "vitest";
import { pageRows, usePages } from "../src/screens/points/pages.ts";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function renderPages(requested: number, count: number | undefined, size: number) {
  let seen: { page: number; pages: number } | undefined;
  function Probe() {
    const [pages] = usePages(requested, count, size);
    seen = pages;
    return null;
  }
  const host = document.body.appendChild(document.createElement("div"));
  const root = createRoot(host);
  act(() => {
    root.render(createElement(Probe));
  });
  act(() => {
    root.unmount();
  });
  host.remove();
  return seen;
}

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

describe("usePages", () => {
  it("does not resize for a size that cannot page", () => {
    expect(renderPages(1, 10, 0)).toEqual({ page: 1, pages: 1 });
    expect(renderPages(1, 10, Number.NaN)).toEqual({ page: 1, pages: 1 });
    expect(renderPages(1, Number.NaN, 2)).toEqual({ page: 1, pages: 1 });
  });

  it("resizes to the pages that exist and starts a non-finite request at page 1", () => {
    expect(renderPages(1, 10, 2)).toEqual({ page: 1, pages: 5 });
    expect(renderPages(Number.POSITIVE_INFINITY, 10, 2)).toEqual({ page: 1, pages: 5 });
  });
});
