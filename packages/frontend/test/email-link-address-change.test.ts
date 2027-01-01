// spec/frontend/emailAction.md, "An email verify or unsubscribe token survives sign-in and is applied once to the signed-in account"
import { afterEach, describe, expect, it, vi } from "vitest";
import { nextAddressChange } from "../src/screens/inbox/linkSignal.ts";

describe("waiting for the next address change", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("settles on an in-app navigation and removes every listener", async () => {
    const handlers = new Map<string, () => void>();
    const removeEventListener = vi.fn((name: string) => {
      handlers.delete(name);
    });
    vi.stubGlobal("window", {
      addEventListener: (name: string, handler: () => void) => {
        handlers.set(name, handler);
      },
      removeEventListener,
    });
    let settled = false;
    const waiting = nextAddressChange(new AbortController().signal).then(() => {
      settled = true;
    });
    expect([...handlers.keys()].sort()).toEqual(["hashchange", "popstate", "slop:address"]);
    handlers.get("slop:address")?.();
    await waiting;
    expect(settled).toBe(true);
    expect(handlers.size).toBe(0);
    expect(removeEventListener).toHaveBeenCalledTimes(3);
  });
});
