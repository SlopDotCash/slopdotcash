// spec/security/privacy.md, "Read authorization comes from the current case roles and is audited before delivery"
import { describe, expect, it } from "vitest";
import { pulled } from "../src/evidence/pulled.ts";

describe("pulled evidence stream", () => {
  it("does not enqueue a chunk that arrives after cancellation", async () => {
    let resolveNext: (part: Uint8Array | undefined) => void = () => {};
    let signalCalled: () => void = () => {};
    const called = new Promise<void>((resolve) => { signalCalled = resolve; });
    let cancelled = false;
    const stream = pulled({
      next: () => {
        signalCalled();
        return new Promise<Uint8Array | undefined>((resolve) => { resolveNext = resolve; });
      },
      cancel: async () => { cancelled = true; },
    });
    const reader = stream.getReader();
    const reading = reader.read();
    await called;
    const cancelling = reader.cancel();
    resolveNext(new Uint8Array([1]));
    await cancelling;
    await expect(reading).resolves.toEqual({ done: true, value: undefined });
    expect(cancelled).toBe(true);
  });

  it("still delivers chunks and then closes", async () => {
    const parts: Array<Uint8Array | undefined> = [new Uint8Array([1, 2]), undefined];
    const reader = pulled({ next: async () => parts.shift(), cancel: async () => {} }).getReader();
    await expect(reader.read()).resolves.toEqual({ done: false, value: new Uint8Array([1, 2]) });
    await expect(reader.read()).resolves.toEqual({ done: true, value: undefined });
  });
});
