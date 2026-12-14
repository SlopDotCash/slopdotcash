// spec/frontend/walletConsent.md, "Discovery offers announced and legacy providers and refuses conflicting ones"
import { describe, expect, it } from "vitest";
import { listenProviders } from "../src/wallets/core/injected.ts";

describe("provider feed change wait", () => {
  it("settles at once when the signal is already aborted", async () => {
    const feed = listenProviders();
    await expect(feed.changed(AbortSignal.abort())).resolves.toBeUndefined();
    feed.stop();
  });

  it("settles when the signal aborts while waiting", async () => {
    const feed = listenProviders();
    const controller = new AbortController();
    const waiting = feed.changed(controller.signal);
    controller.abort();
    await expect(waiting).resolves.toBeUndefined();
    feed.stop();
  });
});
