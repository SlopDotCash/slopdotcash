import { describe, expect, it } from "vitest";
import { nextAddressChange } from "../src/screens/inbox/linkSignal.ts";
describe("address change abort", () => {
  it("an aborted wait settles", async () => {
    const target = new EventTarget();
    (globalThis as { window?: unknown }).window = target;
    const controller = new AbortController();
    const waiting = nextAddressChange(controller.signal);
    controller.abort();
    await expect(waiting).resolves.toBeUndefined();
  });
});
