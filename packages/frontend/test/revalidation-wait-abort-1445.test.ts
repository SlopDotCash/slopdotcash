// spec/frontend/navigation.md, "An identity refresh applies only within the navigation lifetime that requested it"
import { afterEach, describe, expect, it, vi } from "vitest";
import { nextRevalidation } from "../src/session/signals.ts";

describe("aborting a pending revalidation wait", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("resolves when the signal aborts after the wait starts", async () => {
    vi.stubGlobal("window", { addEventListener: vi.fn(), removeEventListener: vi.fn() });
    vi.stubGlobal("document", { addEventListener: vi.fn(), removeEventListener: vi.fn(), visibilityState: "hidden" });
    const controller = new AbortController();
    const waiting = nextRevalidation(controller.signal);
    controller.abort();
    await waiting;
  }, 1000);
});
