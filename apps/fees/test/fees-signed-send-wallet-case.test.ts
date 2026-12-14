// spec/fees/conversion.md, "Native gas is reserved before signing and committed atomically with the signed row"
import { keccak256, serializeTransaction } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { describe, expect, it } from "vitest";
import { verifiedEvmSend } from "../src/journal/signedSend.ts";

describe("verified EVM send", () => {
  it("accepts the reserved wallet spelled with its checksum case", async () => {
    const account = privateKeyToAccount("0x0000000000000000000000000000000000000000000000000000000000000001");
    const transaction = {
      type: "eip1559" as const, chainId: 8453, nonce: 0, gas: 21000n,
      maxFeePerGas: 1n, maxPriorityFeePerGas: 1n, to: account.address, value: 0n,
    };
    const rawTx = await account.signTransaction(transaction);
    const entry = {
      txId: keccak256(rawTx), rawTx, intentHash: keccak256(serializeTransaction(transaction)), wallet: account.address,
    };
    expect(account.address).not.toBe(account.address.toLowerCase());
    expect((await verifiedEvmSend(entry)).kind).toBe("verified");
    expect((await verifiedEvmSend({ ...entry, wallet: "0x0000000000000000000000000000000000000002" })).kind).toBe("refused");
  });
});
