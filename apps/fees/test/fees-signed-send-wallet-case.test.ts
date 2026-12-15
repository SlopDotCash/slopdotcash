// spec/fees/conversion.md, "Only a finalized receipt of one of the row's own attempts settles it"
import { describe, expect, it } from "vitest";
import { keccak256, parseTransaction, serializeTransaction } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { verifiedEvmSend } from "../src/journal/signedSend.ts";

describe("signed send wallet case", () => {
  it("verifies a send whose reserved wallet is checksummed", async () => {
    const account = privateKeyToAccount("0x0000000000000000000000000000000000000000000000000000000000000001");
    const rawTx = await account.signTransaction({
      to: account.address, value: 0n, gas: 21000n, maxFeePerGas: 2n, maxPriorityFeePerGas: 1n, nonce: 0, chainId: 8453,
    });
    const { r: _r, s: _s, v: _v, yParity: _y, ...unsigned } = parseTransaction(rawTx);
    const check = await verifiedEvmSend({
      txId: keccak256(rawTx), rawTx, intentHash: keccak256(serializeTransaction(unsigned)), wallet: account.address,
    });
    expect(account.address).not.toBe(account.address.toLowerCase());
    expect(check.kind).toBe("verified");
  });
});
