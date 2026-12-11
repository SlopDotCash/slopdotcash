// spec/frontend/emailAction.md, "An email verify or unsubscribe token survives sign-in and is applied once to the signed-in account"; spec/frontend/navigation.md, "An identity refresh applies only within the navigation lifetime that requested it"
import { afterEach, describe, expect, it, vi } from "vitest";
import { nextAddressChange } from "../src/screens/inbox/linkSignal.ts";
import { nextRevalidation } from "../src/session/signals.ts";

describe("aborting while waiting", () => {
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
    const removeWindowListener = vi.fn();
    const removeDocumentListener = vi.fn();
    vi.stubGlobal("window", { addEventListener: vi.fn(), removeEventListener: removeWindowListener });
    vi.stubGlobal("document", { addEventListener: vi.fn(), removeEventListener: removeDocumentListener, visibilityState: "hidden" });
    const controller = new AbortController();
    const waiting = nextRevalidation(controller.signal);
    controller.abort();
    await waiting;
    expect(removeWindowListener).toHaveBeenCalledWith("focus", expect.any(Function));
    expect(removeWindowListener).toHaveBeenCalledWith("pageshow", expect.any(Function));
    expect(removeDocumentListener).toHaveBeenCalledWith("visibilitychange", expect.any(Function));
  }, 1000);
});
