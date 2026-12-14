// spec/frontend/composition.md, "Sign-in keeps only a safe same-origin return destination"
import { afterEach, describe, expect, it, vi } from "vitest";
import { navigateWithin } from "../src/app/useAddress.ts";

describe("navigateWithin", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("pushes only a same-origin destination", () => {
    const pushState = vi.fn();
    vi.stubGlobal("history", { pushState });
    vi.stubGlobal("location", { origin: "https://slop.cash", href: "https://slop.cash/blog/x?old=1" });
    navigateWithin("https://evil.example/projects");
    navigateWithin("//evil.example/projects");
    navigateWithin("/\\evil.example/projects");
    navigateWithin("javascript:alert(1)");
    expect(pushState).not.toHaveBeenCalled();
    navigateWithin("/projects?tab=one#top");
    navigateWithin("https://slop.cash/projects");
    expect(pushState).toHaveBeenCalledTimes(2);
    expect(pushState).toHaveBeenLastCalledWith({}, "", "/projects");
    navigateWithin("#top");
    expect(pushState).toHaveBeenLastCalledWith({}, "", "/blog/x?old=1#top");
    navigateWithin("?tab=one");
    expect(pushState).toHaveBeenLastCalledWith({}, "", "/blog/x?tab=one");
    navigateWithin("projects");
    expect(pushState).toHaveBeenLastCalledWith({}, "", "/blog/projects");
    navigateWithin("");
    expect(pushState).toHaveBeenLastCalledWith({}, "", "/blog/x?old=1");
  });
});
