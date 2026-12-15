// spec/frontend/emailAction.md, "An email verify or unsubscribe token survives sign-in and is applied once to the signed-in account"
import { afterEach, describe, expect, it, vi } from "vitest";
import { nextAddressChange } from "../src/screens/inbox/linkSignal.ts";

describe("waiting for the next address change", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("resolves when the wait is aborted, and drops its listeners", async () => {
    const addEventListener = vi.fn();
    const removeEventListener = vi.fn();
    vi.stubGlobal("window", { addEventListener, removeEventListener });
    const controller = new AbortController();
    const waiting = nextAddressChange(controller.signal);
    expect(addEventListener).toHaveBeenCalledWith("hashchange", expect.any(Function));
    controller.abort();
    await waiting;
    expect(removeEventListener).toHaveBeenCalledWith("hashchange", expect.any(Function));
    expect(removeEventListener).toHaveBeenCalledWith("popstate", expect.any(Function));
  }, 1000);
});
