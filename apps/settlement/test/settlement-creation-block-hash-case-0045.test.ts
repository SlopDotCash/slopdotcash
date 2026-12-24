// spec/settlement/vaultSnapshots.md, "Retry recognizes the exact creation transaction before checking a revision"
import { describe, expect, it } from "vitest";
import { minedCreationIssue } from "../src/chain/evm/creation.ts";

type Input = Parameters<typeof minedCreationIssue>[0];
const transactionId = `0x${"a".repeat(64)}` as Input["transactionId"];
const blockHash = `0x${"b".repeat(64)}`;
const plan = {
  from: "0x1111111111111111111111111111111111111111",
  to: "0x2222222222222222222222222222222222222222",
  data: "0x1234",
  value: 0n,
} as Input["plan"];
const input = (transactionBlockHash: string | undefined): Input => ({
  transactionId,
  receipt: { transactionHash: transactionId, blockHash, blockNumber: 7n, status: "success" },
  transaction: {
    hash: transactionId,
    from: plan.from,
    to: plan.to,
    input: plan.data,
    value: 0n,
    blockHash: transactionBlockHash,
  },
  block: { hash: blockHash, number: 7n },
  plan,
});

describe("mined creation recognition", () => {
  it("recognizes the exact creation when the transaction block hash is recorded in capitals (spec/settlement/vaultSnapshots.md, \"Retry recognizes the exact creation transaction\")", () => {
    expect(minedCreationIssue(input(`0X${"B".repeat(64)}`))).toBeUndefined();
    expect(minedCreationIssue(input(blockHash))).toBeUndefined();
  });

  it("still refuses a different or missing transaction block hash", () => {
    expect(minedCreationIssue(input(`0x${"c".repeat(64)}`))).toBe("transactionMismatch");
    expect(minedCreationIssue(input(undefined))).toBe("transactionMismatch");
  });
});
