// spec/frontend/routes.md, "A fragment destination opens its section and stays aligned until it settles or the reader takes over"
import { afterEach, describe, expect, it, vi } from "vitest";
import { listenForFragments } from "../src/platform/hashScroll.ts";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("fragment alignment after unsubscribe", () => {
  it("does not scroll again when fonts finish loading after cleanup", async () => {
    let resolveFonts: () => void = () => {};
    const fontsReady = new Promise<void>((resolve) => {
      resolveFonts = resolve;
    });
    const target = { parentElement: null, dataset: {}, scrollIntoView: vi.fn() };
    vi.stubGlobal("window", {});
    vi.stubGlobal("document", { body: null, fonts: { ready: fontsReady }, getElementById: () => target });
    vi.stubGlobal("location", { href: "https://slop.cash/projects/slop#wallets", hash: "#wallets" });
    vi.stubGlobal("history", { state: null, replaceState: vi.fn() });
    vi.stubGlobal("performance", { now: () => 0, getEntriesByType: () => [] });
    vi.stubGlobal("HTMLDetailsElement", class {});
    vi.stubGlobal("addEventListener", vi.fn());
    vi.stubGlobal("removeEventListener", vi.fn());
    vi.stubGlobal("scrollTo", vi.fn());
    vi.stubGlobal("scrollX", 0);
    vi.stubGlobal("scrollY", 0);

    const cleanup = listenForFragments(() => "AlignTarget" as never, () => false);
    expect(target.scrollIntoView).toHaveBeenCalledTimes(1);
    cleanup();
    resolveFonts();
    await fontsReady;
    await Promise.resolve();
    expect(target.scrollIntoView).toHaveBeenCalledTimes(1);
  });
});
