// spec/security/privacy.md, "Read authorization comes from the current case roles and is audited before delivery"
import { describe, expect, it } from "vitest";
import { pulled } from "../src/evidence/pulled.ts";

describe("pulled stream", () => {
  it("delivers no empty part from a pulled stream", async () => {
    const parts = [new Uint8Array(), new Uint8Array(), new Uint8Array([7])];
    const stream = pulled({ next: () => Promise.resolve(parts.shift()), cancel: () => Promise.resolve() });
    const reader = stream.getReader();
    const first = await reader.read();
    expect(first.done).toBe(false);
    expect([...(first.value ?? [])]).toEqual([7]);
    expect((await reader.read()).done).toBe(true);
  });
});
