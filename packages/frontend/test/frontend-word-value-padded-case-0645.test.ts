// spec/settlement/ownerTransactions.md, "A request is reviewed against current authority and becomes a fixed plan"
import { describe, expect, it } from "vitest";
import { wordValue } from "../src/wallets/owner/evmCalls.ts";

describe("word recording spelling", () => {
  it("reads a padded or capital-prefixed word the same as an ordinary one", () => {
    expect(wordValue(` 0X${"0".repeat(63)}1 `)).toBe(1n);
    expect(wordValue(`0X${"0".repeat(62)}FF`)).toBe(255n);
    expect(wordValue(`0x${"0".repeat(63)}1`)).toBe(1n);
  });

  it("still reads a short, blank or non-string answer as no number", () => {
    expect(wordValue(" 0x123 ")).toBeUndefined();
    expect(wordValue("   ")).toBeUndefined();
    expect(wordValue(42)).toBeUndefined();
  });
});
