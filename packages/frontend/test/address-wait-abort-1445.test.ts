// spec/frontend/emailAction.md, "An email verify or unsubscribe token survives sign-in and is applied once to the signed-in account"
import { afterEach, describe, expect, it, vi } from "vitest";
import { nextAddressChange } from "../src/screens/inbox/linkSignal.ts";

describe("aborting a pending address-change wait", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("resolves when the signal aborts after the wait starts", async () => {
    vi.stubGlobal("window", { addEventListener: vi.fn(), removeEventListener: vi.fn() });
    const controller = new AbortController();
    const waiting = nextAddressChange(controller.signal);
    controller.abort();
    await waiting;
  }, 1000);
});
