// spec/settlement/ownerTransactions.md, "Only the exact finalized submitted transaction completes the request"
import { describe, expect, it } from "vitest";
import { canonicalReceipt, canonicalReceiptAtIndex, type WalletReceipt } from "../src/wallets/owner/evmEvidence.ts";

const hash = `0x${"ab".repeat(32)}`;
const blockHash = `0x${"cd".repeat(32)}`;
const receipt: WalletReceipt = {
  status: "0x1",
  transactionHash: hash,
  blockNumber: 42n,
  blockHash,
  transactionIndex: 0n,
  logs: [],
};

describe("canonical receipt hash casing", () => {
  it("matches a finalized receipt whose hashes are spelled in another hex case", () => {
    expect(canonicalReceipt(receipt, hash.toUpperCase().replace("0X", "0x"), blockHash.toUpperCase().replace("0X", "0x"))).toBe(true);
    expect(
      canonicalReceiptAtIndex(receipt, hash.toUpperCase().replace("0X", "0x"), {
        hash: blockHash.toUpperCase().replace("0X", "0x"),
        number: "0x2a",
        transactions: [hash],
      }),
    ).toBe(true);
  });

  it("still refuses another block hash", () => {
    expect(canonicalReceipt(receipt, hash, `0x${"ef".repeat(32)}`)).toBe(false);
  });
});
