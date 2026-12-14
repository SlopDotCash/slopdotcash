// spec/operations/recordPublication.md, "Every release rebuilds /data/record.json without failing the release and never drops a published receipt"
import { describe, expect, it } from "vitest";
import { chainFinal } from "../src/release/record/receipts.ts";

const citation = 'spec/operations/recordPublication.md, "Every release rebuilds /data/record.json without failing the release and never drops a published receipt"';
const evmTx = `0x${"a".repeat(64)}`;

describe("Release receipt EVM block quantity validation", () => {
  it(`rejects empty, negative, decimal, or non-canonical hex block numbers (${citation})`, async () => {
    for (const badBlock of ["", "   ", "-1", "10", "0x", "0x01", "0x1g"]) {
      const badReceiptRpc = (_url: string, method: string) =>
        Promise.resolve(method === "eth_getTransactionReceipt" ? { status: "0x1", blockNumber: badBlock } : { number: "0x10" });
      expect(await chainFinal(badReceiptRpc, "base-mainnet", evmTx)).toBe(false);

      const badFinalRpc = (_url: string, method: string) =>
        Promise.resolve(method === "eth_getTransactionReceipt" ? { status: "0x1", blockNumber: "0x5" } : { number: badBlock });
      expect(await chainFinal(badFinalRpc, "base-mainnet", evmTx)).toBe(false);
    }
  });

  it(`accepts canonical hex quantities when receipt block is at or below finalized (${citation})`, async () => {
    const finalizedRpc = (_url: string, method: string) =>
      Promise.resolve(method === "eth_getTransactionReceipt" ? { status: "0x1", blockNumber: "0x10" } : { number: "0x10" });
    expect(await chainFinal(finalizedRpc, "base-mainnet", evmTx)).toBe(true);

    const genesisRpc = (_url: string, method: string) =>
      Promise.resolve(method === "eth_getTransactionReceipt" ? { status: "0x1", blockNumber: "0x0" } : { number: "0x0" });
    expect(await chainFinal(genesisRpc, "base-mainnet", evmTx)).toBe(true);

    const unfinalizedRpc = (_url: string, method: string) =>
      Promise.resolve(method === "eth_getTransactionReceipt" ? { status: "0x1", blockNumber: "0x11" } : { number: "0x10" });
    expect(await chainFinal(unfinalizedRpc, "base-mainnet", evmTx)).toBe(false);
  });
});
