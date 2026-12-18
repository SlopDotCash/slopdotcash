// spec/frontend/emailAction.md, "An email verify or unsubscribe token survives sign-in and is applied once to the signed-in account"
import { afterEach, describe, expect, it, vi } from "vitest";
import { nextAddressChange } from "../src/screens/inbox/linkSignal.ts";

describe("nextAddressChange", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("settles when the signal aborts while waiting, and unregisters", async () => {
    const removeEventListener = vi.fn();
    vi.stubGlobal("window", { addEventListener: vi.fn(), removeEventListener });
    const controller = new AbortController();
    const waiting = nextAddressChange(controller.signal);
    controller.abort();
    await expect(waiting).resolves.toBeUndefined();
    expect(removeEventListener).toHaveBeenCalledWith("hashchange", expect.any(Function));
    expect(removeEventListener).toHaveBeenCalledWith("popstate", expect.any(Function));
  }, 1000);

  it("settles on abort even with no window", async () => {
    vi.stubGlobal("window", undefined);
    const controller = new AbortController();
    const waiting = nextAddressChange(controller.signal);
    controller.abort();
    await expect(waiting).resolves.toBeUndefined();
  }, 1000);
});
