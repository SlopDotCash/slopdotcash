import { describe, expect, it } from "vitest";
import { canonicalReceiptAtIndex, transactionOf, type WalletReceipt } from "../src/wallets/owner/evmEvidence.ts";

const lower = `0x${"ab".repeat(32)}`;
const upper = `0x${"AB".repeat(32)}`;
const blockHash = `0x${"cd".repeat(32)}`;

describe("transaction hash matching", () => {
  it(`reads the same hash spelled in capitals as the same transaction (spec/settlement/ownerTransactions.md, "Only the exact finalized submitted transaction completes the request")`, () => {
    expect(transactionOf({ hash: lower, from: "0x1111111111111111111111111111111111111111", to: null, input: "0x", value: "0x0" }, upper)).toBeDefined();
    const receipt: WalletReceipt = { status: "0x1", transactionHash: lower, blockNumber: 5n, blockHash, transactionIndex: 0n, logs: [] };
    expect(canonicalReceiptAtIndex(receipt, upper, { hash: blockHash, number: "0x5", transactions: [lower] })).toBe(true);
    expect(canonicalReceiptAtIndex(receipt, `0x${"ef".repeat(32)}`, { hash: blockHash, number: "0x5", transactions: [lower] })).toBe(false);
  });
});
