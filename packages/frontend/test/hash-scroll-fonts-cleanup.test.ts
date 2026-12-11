// spec/frontend/routes.md, "A fragment destination opens its section and stays aligned until it settles or the reader takes over"
import { afterEach, describe, expect, it, vi } from "vitest";
import { listenForFragments } from "../src/platform/hashScroll.ts";

const decide = (() => "AlignToTarget") as unknown as Parameters<typeof listenForFragments>[0];

function stubPage() {
  let resolveFonts: () => void = () => {};
  const ready = new Promise<void>((resolve) => {
    resolveFonts = resolve;
  });
  const target = { parentElement: null, dataset: {}, scrollIntoView: vi.fn() };
  vi.stubGlobal("window", globalThis);
  vi.stubGlobal("document", { body: null, fonts: { ready }, getElementById: () => target });
  vi.stubGlobal("location", { href: "https://example.test/page#section" });
  vi.stubGlobal("history", {
    state: null as unknown,
    replaceState(this: { state: unknown }, state: unknown) {
      this.state = state;
    },
  });
  vi.stubGlobal("addEventListener", vi.fn());
  vi.stubGlobal("removeEventListener", vi.fn());
  vi.stubGlobal("HTMLDetailsElement", class {});
  vi.stubGlobal("PerformanceNavigationTiming", class {});
  return { target, resolveFonts: () => resolveFonts() };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("fragment alignment fonts callback", () => {
  it("re-aligns when fonts settle while still listening", async () => {
    const { target, resolveFonts } = stubPage();
    const stop = listenForFragments(decide);
    expect(target.scrollIntoView).toHaveBeenCalledTimes(1);
    resolveFonts();
    await Promise.resolve();
    expect(target.scrollIntoView).toHaveBeenCalledTimes(2);
    stop();
  });

  it("does not scroll after the listener is removed", async () => {
    const { target, resolveFonts } = stubPage();
    const stop = listenForFragments(decide);
    expect(target.scrollIntoView).toHaveBeenCalledTimes(1);
    stop();
    resolveFonts();
    await Promise.resolve();
    expect(target.scrollIntoView).toHaveBeenCalledTimes(1);
  });
});
