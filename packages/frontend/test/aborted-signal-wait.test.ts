// spec/frontend/emailAction.md, "An email verify or unsubscribe token survives sign-in and is applied once to the signed-in account"; spec/frontend/navigation.md, "An identity refresh applies only within the navigation lifetime that requested it"
import { afterEach, describe, expect, it, vi } from "vitest";
import { nextAddressChange } from "../src/screens/inbox/linkSignal.ts";
import { nextRevalidation } from "../src/session/signals.ts";

describe("waiting on an already-aborted signal", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("nextAddressChange resolves at once and registers no listener", async () => {
    const addEventListener = vi.fn();
    vi.stubGlobal("window", { addEventListener, removeEventListener: vi.fn() });
    await nextAddressChange(AbortSignal.abort());
    expect(addEventListener).not.toHaveBeenCalled();
  }, 1000);

  it("nextRevalidation resolves at once and registers no listener", async () => {
    const addEventListener = vi.fn();
    vi.stubGlobal("window", { addEventListener, removeEventListener: vi.fn() });
    vi.stubGlobal("document", { addEventListener, removeEventListener: vi.fn(), visibilityState: "hidden" });
    await nextRevalidation(AbortSignal.abort());
    expect(addEventListener).not.toHaveBeenCalled();
  }, 1000);
});

describe("aborting a wait in progress", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("nextAddressChange resolves and removes its listeners", async () => {
    const removeEventListener = vi.fn();
    vi.stubGlobal("window", { addEventListener: vi.fn(), removeEventListener });
    const controller = new AbortController();
    const waiting = nextAddressChange(controller.signal);
    controller.abort();
    await waiting;
    expect(removeEventListener).toHaveBeenCalledWith("hashchange", expect.any(Function));
    expect(removeEventListener).toHaveBeenCalledWith("popstate", expect.any(Function));
  }, 1000);

  it("nextRevalidation resolves and removes its listeners", async () => {
    const removeEventListener = vi.fn();
    vi.stubGlobal("window", { addEventListener: vi.fn(), removeEventListener });
    vi.stubGlobal("document", { addEventListener: vi.fn(), removeEventListener, visibilityState: "hidden" });
    const controller = new AbortController();
    const waiting = nextRevalidation(controller.signal);
    controller.abort();
    await waiting;
    expect(removeEventListener).toHaveBeenCalledWith("focus", expect.any(Function));
    expect(removeEventListener).toHaveBeenCalledWith("visibilitychange", expect.any(Function));
    expect(removeEventListener).toHaveBeenCalledWith("pageshow", expect.any(Function));
  }, 1000);

  it("both resolve on abort even with no window", async () => {
    vi.stubGlobal("window", undefined);
    vi.stubGlobal("document", undefined);
    const address = new AbortController();
    const revalidation = new AbortController();
    const waiting = Promise.all([nextAddressChange(address.signal), nextRevalidation(revalidation.signal)]);
    address.abort();
    revalidation.abort();
    await waiting;
  }, 1000);
});
