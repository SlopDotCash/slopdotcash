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

describe("aborting a wait that already started", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("nextAddressChange resolves when its signal aborts after the wait starts", async () => {
    vi.stubGlobal("window", { addEventListener: vi.fn(), removeEventListener: vi.fn() });
    const controller = new AbortController();
    const waiting = nextAddressChange(controller.signal);
    controller.abort();
    await waiting;
  }, 1000);

  it("nextRevalidation resolves when its signal aborts after the wait starts", async () => {
    vi.stubGlobal("window", { addEventListener: vi.fn(), removeEventListener: vi.fn() });
    vi.stubGlobal("document", { addEventListener: vi.fn(), removeEventListener: vi.fn(), visibilityState: "hidden" });
    const controller = new AbortController();
    const waiting = nextRevalidation(controller.signal);
    controller.abort();
    await waiting;
  }, 1000);
});
