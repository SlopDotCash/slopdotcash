// spec/operations/recordPublication.md, "Every release rebuilds /data/record.json without failing the release and never drops a published receipt"
import { describe, expect, it } from "vitest";
import { chainFinal, type RpcCaller } from "../src/release/record/receipts.ts";

const citation = 'spec/operations/recordPublication.md, "Every release rebuilds /data/record.json without failing the release and never drops a published receipt"';

const tx = `0x${"a".repeat(64)}`;

function rpc(receiptBlock: unknown, finalBlock: unknown): RpcCaller {
  return async (_url, method) =>
    method === "eth_getTransactionReceipt"
      ? { status: "0x1", blockNumber: receiptBlock }
      : { number: finalBlock };
}

describe("EVM receipt finality", () => {
  it(`accepts a receipt at or below the finalized block (${citation})`, async () => {
    await expect(chainFinal(rpc("0x1a", "0x1a"), "base-mainnet", tx)).resolves.toBe(true);
    await expect(chainFinal(rpc("0x0", "0x1a"), "base-mainnet", tx)).resolves.toBe(true);
    await expect(chainFinal(rpc("0x1b", "0x1a"), "base-mainnet", tx)).resolves.toBe(false);
  });

  it(`does not call a receipt final on a block number no node can answer (${citation})`, async () => {
    for (const [receiptBlock, finalBlock] of [
      ["", ""],
      ["26", "26"],
      [" 0x1a", "0x1a"],
      ["+26", "26"],
      ["0x001a", "0x1a"],
      ["0x1A", "0x1a"],
      ["0x1a", ""],
      ["0x1a", "26"],
      [26, "0x1a"],
      [null, "0x1a"],
    ] as const) {
      await expect(chainFinal(rpc(receiptBlock, finalBlock), "base-mainnet", tx)).resolves.toBe(false);
    }
  });
});
