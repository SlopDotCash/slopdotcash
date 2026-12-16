// spec/security/privacy.md, "Read authorization comes from the current case roles and is audited before delivery"
import { describe, expect, it } from "vitest";
import { pulled } from "../src/evidence/pulled.ts";

describe("pulled evidence stream cancellation", () => {
  it("drops a part that arrives after the reader cancels instead of enqueueing on a closed stream", async () => {
    let resolveNext: (part: Uint8Array | undefined) => void = () => undefined;
    let cancels = 0;
    const stream = pulled({
      next: () => new Promise<Uint8Array | undefined>((resolve) => { resolveNext = resolve; }),
      cancel: async () => { cancels += 1; },
    });
    const reader = stream.getReader();
    const reading = reader.read();
    await reader.cancel();
    resolveNext(new Uint8Array([1, 2, 3]));
    await expect(reading).resolves.toEqual({ done: true, value: undefined });
    expect(cancels).toBe(1);
    await expect(reader.read()).resolves.toEqual({ done: true, value: undefined });
  });

  it("still delivers parts and closes at the end when nobody cancels", async () => {
    const parts: Array<Uint8Array | undefined> = [new Uint8Array([4]), new Uint8Array([5]), undefined];
    const stream = pulled({ next: async () => parts.shift(), cancel: async () => undefined });
    const reader = stream.getReader();
    await expect(reader.read()).resolves.toEqual({ done: false, value: new Uint8Array([4]) });
    await expect(reader.read()).resolves.toEqual({ done: false, value: new Uint8Array([5]) });
    await expect(reader.read()).resolves.toEqual({ done: true, value: undefined });
  });
});
