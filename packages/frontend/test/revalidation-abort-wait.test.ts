// spec/frontend/navigation.md, "An identity refresh applies only within the navigation lifetime that requested it"
import { afterEach, describe, expect, it, vi } from "vitest";
import { nextRevalidation } from "../src/session/signals.ts";

describe("nextRevalidation", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("settles when the signal aborts while waiting, and unregisters", async () => {
    const removeWindowListener = vi.fn();
    const removeDocumentListener = vi.fn();
    vi.stubGlobal("window", { addEventListener: vi.fn(), removeEventListener: removeWindowListener });
    vi.stubGlobal("document", { addEventListener: vi.fn(), removeEventListener: removeDocumentListener, visibilityState: "hidden" });
    const controller = new AbortController();
    const waiting = nextRevalidation(controller.signal);
    controller.abort();
    await expect(waiting).resolves.toBeUndefined();
    expect(removeWindowListener).toHaveBeenCalledWith("focus", expect.any(Function));
    expect(removeDocumentListener).toHaveBeenCalledWith("visibilitychange", expect.any(Function));
  }, 1000);

  it("settles on abort even with no window or document", async () => {
    vi.stubGlobal("window", undefined);
    vi.stubGlobal("document", undefined);
    const controller = new AbortController();
    const waiting = nextRevalidation(controller.signal);
    controller.abort();
    await expect(waiting).resolves.toBeUndefined();
  }, 1000);
});
