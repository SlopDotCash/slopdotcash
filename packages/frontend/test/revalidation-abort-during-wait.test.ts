// spec/frontend/navigation.md, "An identity refresh applies only within the navigation lifetime that requested it"
import { afterEach, describe, expect, it, vi } from "vitest";
import { nextRevalidation } from "../src/session/signals.ts";

describe("waiting for revalidation", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("settles when the signal aborts during the wait", async () => {
    vi.stubGlobal("window", new EventTarget());
    vi.stubGlobal(
      "document",
      Object.assign(new EventTarget(), { visibilityState: "hidden" }),
    );
    const controller = new AbortController();
    const waiting = nextRevalidation(controller.signal);
    controller.abort();
    await expect(waiting).resolves.toBeUndefined();
  }, 1000);
});
