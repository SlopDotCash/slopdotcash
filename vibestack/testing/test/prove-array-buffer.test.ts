import { describe, expect, it } from "vitest";
import { prove } from "../../machine.ts";

describe("prove ArrayBuffer state", () => {
  it("keeps the bytes when the same buffer is proven twice", () => {
    const buffer = new Uint8Array([1, 2, 3]).buffer;
    const first = prove("spec", buffer, { type: "a" });
    const second = prove("spec", buffer, { type: "b" });
    expect(first).toBe(buffer);
    expect(second).not.toBe(buffer);
    expect(second.byteLength).toBe(3);
    expect([...new Uint8Array(second)]).toEqual([1, 2, 3]);
  });
});
