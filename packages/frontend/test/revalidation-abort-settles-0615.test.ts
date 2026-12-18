// spec/frontend/navigation.md, "An identity refresh applies only within the navigation lifetime that requested it"
import { afterEach, describe, expect, it, vi } from "vitest";
import { nextRevalidation } from "../src/session/signals.ts";

describe("aborting a revalidation wait", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("settles the wait and drops its listeners", async () => {
    const windowListeners = new Map<string, unknown>();
    const documentListeners = new Map<string, unknown>();
    vi.stubGlobal("window", {
      addEventListener: (name: string, listener: unknown) => windowListeners.set(name, listener),
      removeEventListener: (name: string) => windowListeners.delete(name),
    });
    vi.stubGlobal("document", {
      addEventListener: (name: string, listener: unknown) => documentListeners.set(name, listener),
      removeEventListener: (name: string) => documentListeners.delete(name),
      visibilityState: "hidden",
    });
    const controller = new AbortController();
    let settled = false;
    const waiting = nextRevalidation(controller.signal).then(() => {
      settled = true;
    });
    expect([...windowListeners.keys()].sort()).toEqual(["focus", "pageshow"]);
    expect([...documentListeners.keys()]).toEqual(["visibilitychange"]);
    controller.abort();
    await Promise.race([waiting, new Promise((resolve) => setTimeout(resolve, 500))]);
    expect(settled).toBe(true);
    expect(windowListeners.size).toBe(0);
    expect(documentListeners.size).toBe(0);
  });
});
