// spec/settlement/vaultSnapshots.md, "Only a reviewed registry binding can obtain totals"
import { describe, expect, it } from "vitest";
import { answerWords } from "../src/chain/evm/abi.ts";

const word = `0x${"0".repeat(63)}5`;

describe("answer words", () => {
  it("refuses a count naming no whole words", () => {
    expect(answerWords(word, Number.NaN)).toBeUndefined();
    expect(answerWords(word, Number.POSITIVE_INFINITY)).toBeUndefined();
    expect(answerWords(word, -1)).toBeUndefined();
    expect(answerWords(word, 0.5)).toBeUndefined();
    expect(answerWords(word, 1)).toEqual([`${"0".repeat(63)}5`]);
    expect(answerWords("0x", 0)).toEqual([]);
  });
});
