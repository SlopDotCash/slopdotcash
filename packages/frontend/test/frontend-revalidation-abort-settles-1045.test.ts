import { afterEach, describe, expect, it, vi } from "vitest";
import { nextRevalidation } from "../src/session/signals.ts";

describe("nextRevalidation abort", () => {
  afterEach(() => { vi.unstubAllGlobals(); });
  it("settles when the signal aborts while waiting", async () => {
    vi.stubGlobal("window", { addEventListener: vi.fn(), removeEventListener: vi.fn() });
    vi.stubGlobal("document", { addEventListener: vi.fn(), removeEventListener: vi.fn(), visibilityState: "hidden" });
    const controller = new AbortController();
    const waiting = nextRevalidation(controller.signal);
    controller.abort();
    await expect(waiting).resolves.toBeUndefined();
  }, 1000);
});
