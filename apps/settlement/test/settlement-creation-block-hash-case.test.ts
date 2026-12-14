// spec/settlement/vaultSnapshots.md, "Retry recognizes the exact creation transaction before checking a revision"
import { describe, expect, it } from "vitest";
import { minedCreationIssue } from "../src/chain/evm/creation.ts";
import type { Bytes32, EvmAddress, Hex } from "../src/chain/evm/abi.ts";

const transactionId = `0x${"a".repeat(64)}` as Bytes32;
const blockHash = `0x${"b".repeat(64)}`;
const from = `0x${"1".repeat(40)}` as EvmAddress;
const to = `0x${"2".repeat(40)}` as EvmAddress;

function issueWith(transactionBlockHash: string) {
  return minedCreationIssue({
    transactionId,
    receipt: { transactionHash: transactionId, blockHash, blockNumber: 7n, status: "success" },
    transaction: { hash: transactionId, from, to, input: "0x1234" as Hex, value: 0n, blockHash: transactionBlockHash },
    block: { hash: blockHash, number: 7n },
    plan: { from, to, data: "0x1234" as Hex, value: 0n },
  });
}

describe("minedCreationIssue block hash spelling", () => {
  it("accepts the same block hash in another case and still refuses a different hash", () => {
    expect(issueWith(blockHash)).toBeUndefined();
    expect(issueWith(`0x${"B".repeat(64)}`)).toBeUndefined();
    expect(issueWith(`0x${"c".repeat(64)}`)).toBe("transactionMismatch");
  });
});
