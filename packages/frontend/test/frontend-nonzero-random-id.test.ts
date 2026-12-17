import { describe, expect, it, vi } from "vitest";
import { randomUint64String } from "../src/wallets/fee/solanaFeeHelpers.ts";
describe("nonzero random id", () => {
  it("a random id is never zero", () => {
    let calls = 0;
    vi.stubGlobal("crypto", { getRandomValues: (bytes: Uint8Array) => { calls += 1; if (calls > 1) bytes[0] = 7; return bytes; } });
    expect(randomUint64String()).toBe("7");
    vi.unstubAllGlobals();
  });
});
