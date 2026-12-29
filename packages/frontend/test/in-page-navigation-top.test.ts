// @vitest-environment happy-dom
// spec/frontend/routes.md, "A fragment destination opens its section and stays aligned until it settles or the reader takes over"
import { afterEach, describe, expect, it, vi } from "vitest";
import { navigateWithin } from "../src/app/useAddress.ts";

describe("in-page navigation", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    history.replaceState({}, "", "/");
  });

  it("scrolls to the top when the page changes without a fragment", () => {
    const scroll = vi.fn();
    vi.stubGlobal("scrollTo", scroll);
    history.replaceState({}, "", "/blog");
    navigateWithin("/blog/a-post");
    expect(location.pathname).toBe("/blog/a-post");
    expect(scroll).toHaveBeenCalledWith({ top: 0, left: 0, behavior: "instant" });
  });

  it("keeps the viewport for a query-only change and for a fragment destination", () => {
    const scroll = vi.fn();
    vi.stubGlobal("scrollTo", scroll);
    history.replaceState({}, "", "/");
    navigateWithin("/?audience=maintainers");
    navigateWithin("/blog#latest");
    expect(scroll).not.toHaveBeenCalled();
  });
});
