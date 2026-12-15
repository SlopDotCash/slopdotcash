// spec/settlement/escrow.md, "Events apply once, in canonical block and event order"; spec/settlement/vaultSnapshots.md, "Only a reviewed registry binding can obtain totals"; spec/contracts/evmEscrow.md, "The owner withdraws free funds to itself less the 2% fee"; spec/contracts/evmEscrow.md, "The owner pledges an amount to each of up to twelve months, raising but never lowering an open pledge"
import { describe, expect, it } from "vitest";
import { wordBool, wordUint } from "../src/chain/evm/abi.ts";
describe("word unreadable", () => {
  it("a word that is no hex reads as no value, not a throw", () => {
    expect(wordUint("zz", 10n)).toBeUndefined();
    expect(wordUint("", 10n)).toBeUndefined();
    expect(wordBool("zz")).toBeUndefined();
    expect(wordBool("")).toBeUndefined();
  });
  it("a hex word still reads", () => {
    expect(wordUint("0a", 10n)).toBe(10n);
    expect(wordUint("0b", 10n)).toBeUndefined();
    expect(wordBool("01")).toBe(true);
    expect(wordBool("00")).toBe(false);
  });
});
