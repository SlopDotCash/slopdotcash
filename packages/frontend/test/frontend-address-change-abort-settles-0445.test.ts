import { afterEach, describe, expect, it, vi } from "vitest";
import { nextAddressChange } from "../src/screens/inbox/linkSignal.ts";

describe("aborting the wait for the next address change", () => {
  afterEach(() => { vi.unstubAllGlobals(); });
  it("settles instead of hanging", async () => {
    vi.stubGlobal("window", { addEventListener: vi.fn(), removeEventListener: vi.fn() });
    const controller = new AbortController();
    const waiting = nextAddressChange(controller.signal);
    controller.abort();
    await expect(waiting).resolves.toBeUndefined();
  });
});
