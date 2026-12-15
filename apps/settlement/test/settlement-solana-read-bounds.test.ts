// spec/settlement/money.md, "Contract amounts stay inside the unsigned integer range of their network"
import { describe, expect, it } from "vitest";
import { readI64, readU32, readU64 } from "../src/chain/solana/bytes.ts";

const bytes = new Uint8Array([1, 0, 0, 0, 2, 0, 0, 0]);

describe("Solana integer reads", () => {
  it("reads zero outside the bytes instead of throwing", () => {
    expect(readU32(bytes, -1)).toBe(0);
    expect(readU32(bytes, 5)).toBe(0);
    expect(readU32(bytes, 1.5)).toBe(0);
    expect(readU64(bytes, 1)).toBe(0n);
    expect(readI64(bytes, Number.NaN)).toBe(0n);
  });
  it("still reads whole integers inside the bytes", () => {
    expect(readU32(bytes, 0)).toBe(1);
    expect(readU32(bytes, 4)).toBe(2);
    expect(readU64(bytes, 0)).toBe(8589934593n);
    expect(readI64(bytes, 0)).toBe(8589934593n);
  });
});
