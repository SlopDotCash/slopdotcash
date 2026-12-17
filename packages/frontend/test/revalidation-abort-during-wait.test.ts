// spec/frontend/navigation.md, "An identity refresh applies only within the navigation lifetime that requested it"
import { afterEach, describe, expect, it, vi } from "vitest";
import { nextRevalidation } from "../src/session/signals.ts";

describe("aborting a revalidation wait", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("settles when the signal aborts during the wait", async () => {
    const removeEventListener = vi.fn();
    vi.stubGlobal("window", { addEventListener: vi.fn(), removeEventListener });
    vi.stubGlobal("document", { addEventListener: vi.fn(), removeEventListener, visibilityState: "hidden" });
    const controller = new AbortController();
    const waiting = nextRevalidation(controller.signal);
    controller.abort();
    await expect(waiting).resolves.toBeUndefined();
    expect(removeEventListener).toHaveBeenCalledWith("focus", expect.any(Function));
  }, 1000);
});
