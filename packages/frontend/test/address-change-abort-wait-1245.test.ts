import { afterEach, describe, expect, it, vi } from "vitest";
import { nextAddressChange } from "../src/screens/inbox/linkSignal.ts";

describe("nextAddressChange", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("settles when the signal aborts while waiting", async () => {
    vi.stubGlobal("window", { addEventListener: vi.fn(), removeEventListener: vi.fn() });
    const controller = new AbortController();
    const waiting = nextAddressChange(controller.signal);
    controller.abort();
    await expect(waiting).resolves.toBeUndefined();
  }, 1000);

  it("still settles at once on an already-aborted signal", async () => {
    const addEventListener = vi.fn();
    vi.stubGlobal("window", { addEventListener, removeEventListener: vi.fn() });
    await nextAddressChange(AbortSignal.abort());
    expect(addEventListener).not.toHaveBeenCalled();
  }, 1000);
});
