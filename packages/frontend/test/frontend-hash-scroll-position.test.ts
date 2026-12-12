// spec/frontend/routes.md, "A fragment destination opens its section and stays aligned until it settles or the reader takes over"
import { afterEach, describe, expect, it, vi } from "vitest";
import { listenForFragments } from "../src/platform/hashScroll.ts";

const href = "https://slop.cash/projects/tool#funding";

class FakeNavigationTiming {
  readonly type = "back_forward";
}

function listenWithStoredPosition(stored: string) {
  const values = new Map([["slop:hash-scroll:k1", stored]]);
  const scrollTo = vi.fn();
  vi.stubGlobal("window", {});
  vi.stubGlobal("document", { body: null, fonts: undefined, getElementById: vi.fn(() => null) });
  vi.stubGlobal("location", { href });
  vi.stubGlobal("history", { state: { __slopHashScroll: { key: "k1", href } }, replaceState: vi.fn() });
  vi.stubGlobal("performance", { getEntriesByType: () => [new FakeNavigationTiming()], now: () => 0 });
  vi.stubGlobal("PerformanceNavigationTiming", FakeNavigationTiming);
  vi.stubGlobal("sessionStorage", {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
    removeItem: (key: string) => values.delete(key),
  });
  vi.stubGlobal("addEventListener", vi.fn());
  vi.stubGlobal("removeEventListener", vi.fn());
  vi.stubGlobal("scrollTo", scrollTo);
  const stop = listenForFragments(() => "RestorePosition", () => false);
  return { scrollTo, stop };
}

describe("restoring a stored fragment scroll position", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("does not restore a position that is not finite", () => {
    const { scrollTo, stop } = listenWithStoredPosition('{"left":1e999,"top":10}');
    expect(scrollTo).not.toHaveBeenCalled();
    stop();
  });

  it("still restores a finite stored position", () => {
    const { scrollTo, stop } = listenWithStoredPosition('{"left":10,"top":20}');
    expect(scrollTo).toHaveBeenCalledWith({ left: 10, top: 20, behavior: "instant" });
    stop();
  });
});
