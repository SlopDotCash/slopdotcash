import { expect, test } from "bun:test";
import { EvmChain } from "./evm";

test("finalizeSteps accepts a block hash differing only in hex case", async () => {
  const chain = new EvmChain("http://127.0.0.1:1", 84532, async () => {});
  const tx = "0x" + "ab".repeat(32);
  chain.rpc = async (method: string, params: unknown[]) => {
    if (method === "eth_getBlockByNumber" && params[0] === "finalized")
      return { number: "0x10" };
    if (method === "eth_getTransactionReceipt")
      return { transactionHash: tx, blockNumber: "0x10", blockHash: "0x" + "cd".repeat(32), status: "0x1" };
    if (method === "eth_getBlockByNumber")
      return { hash: "0x" + "CD".repeat(32) };
    throw new Error(method);
  };
  const done = await chain.finalizeSteps({
    step: { transactionId: tx, raw: "0x", from: "0x0", block: "16", status: "success" },
  } as never);
  expect(done.block).toBe("16");
});
