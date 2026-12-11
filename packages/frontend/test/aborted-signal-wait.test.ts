// spec/frontend/emailAction.md, "An email verify or unsubscribe token survives sign-in and is applied once to the signed-in account"; spec/frontend/navigation.md, "An identity refresh applies only within the navigation lifetime that requested it"
import { afterEach, describe, expect, it, vi } from "vitest";
import { nextAddressChange } from "../src/screens/inbox/linkSignal.ts";
import { nextRevalidation } from "../src/session/signals.ts";

const settledWithin = async (promise: Promise<void>): Promise<boolean> =>
  Promise.race([promise.then(() => true), new Promise<boolean>((resolve) => setTimeout(() => resolve(false), 50))]);

describe("waiting on an already-aborted signal", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("nextAddressChange resolves at once and registers no listener", async () => {
    const addEventListener = vi.fn();
    vi.stubGlobal("window", { addEventListener, removeEventListener: vi.fn() });
    await expect(settledWithin(nextAddressChange(AbortSignal.abort()))).resolves.toBe(true);
    expect(addEventListener).not.toHaveBeenCalled();
  });

  it("nextRevalidation resolves at once and registers no listener", async () => {
    const addEventListener = vi.fn();
    vi.stubGlobal("window", { addEventListener, removeEventListener: vi.fn() });
    vi.stubGlobal("document", { addEventListener, removeEventListener: vi.fn(), visibilityState: "hidden" });
    await expect(settledWithin(nextRevalidation(AbortSignal.abort()))).resolves.toBe(true);
    expect(addEventListener).not.toHaveBeenCalled();
  });
});
