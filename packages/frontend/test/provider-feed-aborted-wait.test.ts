// spec/frontend/walletConsent.md, "Discovery offers announced and legacy providers and refuses conflicting ones"
import { afterEach, describe, expect, it, vi } from "vitest";
import { listenProviders } from "../src/wallets/core/injected.ts";

vi.mock("@wallet-standard/app", () => ({
  getWallets: () => ({ on: () => () => undefined, get: () => [] }),
}));

describe("provider feed change wait", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('resolves at once when the wait signal has already aborted (spec/frontend/walletConsent.md, "Discovery offers announced and legacy providers and refuses conflicting ones")', async () => {
    vi.stubGlobal("window", new EventTarget());
    const feed = listenProviders();
    await expect(feed.changed(AbortSignal.abort())).resolves.toBeUndefined();
    feed.stop();
  });

  it('still resolves when the signal aborts after the wait starts (spec/frontend/walletConsent.md, "Discovery offers announced and legacy providers and refuses conflicting ones")', async () => {
    vi.stubGlobal("window", new EventTarget());
    const feed = listenProviders();
    const controller = new AbortController();
    const waiting = feed.changed(controller.signal);
    controller.abort();
    await expect(waiting).resolves.toBeUndefined();
    feed.stop();
  });

  it('without a window, resolves at once when the wait signal has already aborted', async () => {
    expect(typeof window).toBe("undefined");
    const feed = listenProviders();
    await expect(feed.changed(AbortSignal.abort())).resolves.toBeUndefined();
    feed.stop();
  });

  it('without a window, still resolves when the signal aborts after the wait starts', async () => {
    expect(typeof window).toBe("undefined");
    const feed = listenProviders();
    const controller = new AbortController();
    const waiting = feed.changed(controller.signal);
    controller.abort();
    await expect(waiting).resolves.toBeUndefined();
    feed.stop();
  });
});
