import { afterEach, describe, expect, it, vi } from "vitest";
import { pageHidden } from "../src/screens/funding/vault/pageVisibility.ts";

describe("whether the page is hidden", () => {
  afterEach(() => vi.unstubAllGlobals());
  it("honours document.hidden when visibilityState is absent", () => {
    vi.stubGlobal("document", { hidden: true });
    expect(pageHidden()).toBe(true);
    vi.stubGlobal("document", { hidden: false });
    expect(pageHidden()).toBe(false);
  });
  it("treats prerendering and a capitalised state as hidden, visible as visible", () => {
    vi.stubGlobal("document", { visibilityState: "prerender", hidden: false });
    expect(pageHidden()).toBe(true);
    vi.stubGlobal("document", { visibilityState: "Hidden", hidden: false });
    expect(pageHidden()).toBe(true);
    vi.stubGlobal("document", { visibilityState: "visible", hidden: false });
    expect(pageHidden()).toBe(false);
  });
});
