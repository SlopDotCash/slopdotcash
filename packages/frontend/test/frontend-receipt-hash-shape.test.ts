// spec/settlement/ownerTransactions.md, "Only the exact finalized submitted transaction completes the request"
import { describe, expect, it } from "vitest";
import { blockHashOf, receiptOf } from "../src/wallets/owner/evmEvidence.ts";

const hash = `0x${"a".repeat(64)}`;
const receipt = (transactionHash: string, blockHash: string) => ({ status: "0x1", transactionHash, blockNumber: "0x10", blockHash, logs: [] });

describe("wallet receipt evidence", () => {
  it("refuses a receipt or block naming no hash", () => {
    expect(receiptOf(receipt("not-a-hash", hash))).toBeUndefined();
    expect(receiptOf(receipt(hash, "0x1234"))).toBeUndefined();
    expect(receiptOf(receipt(hash, hash))?.transactionHash).toBe(hash);
    expect(blockHashOf({ hash: "not-a-hash" })).toBeUndefined();
    expect(blockHashOf({ hash })).toBe(hash);
  });
});
