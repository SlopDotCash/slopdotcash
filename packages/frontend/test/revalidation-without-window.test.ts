// spec/frontend/navigation.md, "An identity refresh applies only within the navigation lifetime that requested it"
import { afterEach, describe, expect, it, vi } from "vitest";
import { nextRevalidation } from "../src/session/signals.ts";

describe("waiting for revalidation without a window", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("still settles when the signal aborts", async () => {
    vi.stubGlobal("window", undefined);
    vi.stubGlobal("document", undefined);
    const controller = new AbortController();
    const waiting = nextRevalidation(controller.signal);
    controller.abort();
    await expect(waiting).resolves.toBeUndefined();
  }, 1000);
});
