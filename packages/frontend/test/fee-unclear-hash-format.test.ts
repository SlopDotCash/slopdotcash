// spec/frontend/feePages.md, "The wallet is asked only after a fresh read shows the same amount due, from one saved attempt per item"
import { describe, expect, it } from "vitest";
import { enteredTransactionHash } from "../src/screens/fee/enteredHash.ts";

describe("fee unclear entered hash", () => {
  it("keeps only a transaction hash as the entered candidate (spec/frontend/feePages.md, \"The wallet is asked only after a fresh read shows the same amount due, from one saved attempt per item\")", () => {
    const hash = `0x${"a".repeat(64)}`;
    expect(enteredTransactionHash(hash)).toBe(hash);
    expect(enteredTransactionHash(`  ${hash}  `)).toBe(hash);
    expect(enteredTransactionHash("0x123")).toBeUndefined();
    expect(enteredTransactionHash("a".repeat(64))).toBeUndefined();
    expect(enteredTransactionHash(`0x${"a".repeat(40)}`)).toBeUndefined();
    expect(enteredTransactionHash("")).toBeUndefined();
  });
});
