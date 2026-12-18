// spec/frontend/emailAction.md, "An email verify or unsubscribe token survives sign-in and is applied once to the signed-in account"; spec/frontend/navigation.md, "An identity refresh applies only within the navigation lifetime that requested it"
import { afterEach, describe, expect, it, vi } from "vitest";
import { nextAddressChange } from "../src/screens/inbox/linkSignal.ts";
import { nextRevalidation } from "../src/session/signals.ts";

describe("waiting on an aborted signal", () => {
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

  it("nextRevalidation settles when aborted mid-wait", async () => {
    const listeners = new Map<string, () => void>();
    const addEventListener = vi.fn((type: string, listener: () => void) => listeners.set(type, listener));
    vi.stubGlobal("window", { addEventListener, removeEventListener: vi.fn() });
    vi.stubGlobal("document", { addEventListener, removeEventListener: vi.fn(), visibilityState: "hidden" });
    const controller = new AbortController();
    const waiting = nextRevalidation(controller.signal);
    controller.abort();
    await waiting;
  }, 1000);
});
