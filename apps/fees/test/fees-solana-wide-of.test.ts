// spec/fees/conversion.md, "Native gas is reserved before signing and committed atomically with the signed row"
import { describe, expect, it } from "vitest";
import { wideOf } from "../src/solana/bytes.ts";

describe("wideOf", () => {
  it("names no wide value for a negative count", () => {
    expect(wideOf(-5)).toBe(-1n);
    expect(wideOf(0)).toBe(0n);
    expect(wideOf(42)).toBe(42n);
    expect(wideOf(1.5)).toBe(-1n);
  });
});
