// spec/frontend/emailAction.md, "An email verify or unsubscribe token survives sign-in and is applied once to the signed-in account"
import { afterEach, describe, expect, it, vi } from "vitest";
import { nextAddressChange } from "../src/screens/inbox/linkSignal.ts";

describe("address change wait", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("settles an address change wait its signal aborts and removes its listeners", async () => {
    const listeners = new Map<string, () => void>();
    vi.stubGlobal("window", {
      addEventListener: (name: string, listener: () => void) => listeners.set(name, listener),
      removeEventListener: (name: string) => listeners.delete(name),
    });
    const controller = new AbortController();
    let settled = false;
    const waiting = nextAddressChange(controller.signal).then(() => {
      settled = true;
    });
    expect([...listeners.keys()].sort()).toEqual(["hashchange", "popstate"]);
    controller.abort();
    await waiting;
    expect(settled).toBe(true);
    expect(listeners.size).toBe(0);
  }, 1000);

  it("settles an address change wait on hashchange", async () => {
    const listeners = new Map<string, () => void>();
    vi.stubGlobal("window", {
      addEventListener: (name: string, listener: () => void) => listeners.set(name, listener),
      removeEventListener: (name: string) => listeners.delete(name),
    });
    const waiting = nextAddressChange(new AbortController().signal);
    listeners.get("hashchange")?.();
    await waiting;
    expect(listeners.size).toBe(0);
  }, 1000);
});
