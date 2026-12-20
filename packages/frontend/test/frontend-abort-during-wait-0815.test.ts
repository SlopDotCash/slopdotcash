import { afterEach, describe, expect, it, vi } from "vitest";
import { nextAddressChange } from "../src/screens/inbox/linkSignal.ts";
import { nextRevalidation } from "../src/session/signals.ts";

describe("aborting a wait in progress", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("nextAddressChange settles when aborted mid-wait", async () => {
    vi.stubGlobal("window", { addEventListener: vi.fn(), removeEventListener: vi.fn() });
    const controller = new AbortController();
    const waiting = nextAddressChange(controller.signal);
    controller.abort();
    await waiting;
  }, 1000);

  it("nextRevalidation settles when aborted mid-wait", async () => {
    vi.stubGlobal("window", { addEventListener: vi.fn(), removeEventListener: vi.fn() });
    vi.stubGlobal("document", { addEventListener: vi.fn(), removeEventListener: vi.fn(), visibilityState: "hidden" });
    const controller = new AbortController();
    const waiting = nextRevalidation(controller.signal);
    controller.abort();
    await waiting;
  }, 1000);

  it("both settle on abort with no window at all", async () => {
    const first = new AbortController();
    const address = nextAddressChange(first.signal);
    first.abort();
    await address;
    const second = new AbortController();
    const revalidation = nextRevalidation(second.signal);
    second.abort();
    await revalidation;
  }, 1000);
});
