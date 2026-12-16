// spec/settlement/ownerTransactions.md, "Only the exact finalized submitted transaction completes the request"
import { describe, expect, it } from "vitest";
import { canonicalReceipt, transactionOf, type WalletReceipt } from "../src/wallets/owner/evmEvidence.ts";

const receipt: WalletReceipt = {
  status: "0x1",
  transactionHash: "0xAAbb",
  blockNumber: 1n,
  blockHash: "0xabcdef",
  transactionIndex: 0n,
  logs: [],
};

describe("receipt hash spelling", () => {
  it("a canonical block hash in another hex case is the same block", () => {
    expect(canonicalReceipt(receipt, "0xaabb", "0xABCDEF")).toBe(true);
    expect(canonicalReceipt(receipt, "0xaabb", "0xabcdeg")).toBe(false);
    expect(canonicalReceipt(receipt, "0xaabb", undefined)).toBe(false);
  });

  it("an expected transaction hash in another hex case still matches", () => {
    const transaction = { hash: "0xaabb", from: "0x1", to: null, input: "0x", value: "0x0" };
    expect(transactionOf(transaction, "0xAABB")).toBeDefined();
    expect(transactionOf(transaction, "0xaabc")).toBeUndefined();
  });
});
