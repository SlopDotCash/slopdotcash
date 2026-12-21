// spec/settlement/ownerTransactions.md, "A request is reviewed against current authority and becomes a fixed plan"
import { describe, expect, it } from "vitest";
import { codeBytes } from "../src/wallets/owner/evmCalls.ts";

describe("contract code recording spelling", () => {
  it("reads padded or capital-prefixed code the same as ordinary code", () => {
    expect(codeBytes(" 0XAB12 ")).toEqual(new Uint8Array([0xab, 0x12]));
    expect(codeBytes("0xab12")).toEqual(new Uint8Array([0xab, 0x12]));
  });

  it("still reads empty, odd-length, blank or non-string code as no bytes", () => {
    expect(codeBytes("0x")).toBeUndefined();
    expect(codeBytes(" 0xabc ")).toBeUndefined();
    expect(codeBytes("   ")).toBeUndefined();
    expect(codeBytes(42)).toBeUndefined();
  });
});
