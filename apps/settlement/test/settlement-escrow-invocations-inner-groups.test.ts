import { assert, describe, it } from "@effect/vitest";
import type { Address, Blockhash, FetchedTransaction } from "@repo/platform/chain/solanaWire";
import { anchorDiscriminator, escrowInvocations } from "../src/chain/solana/instructions.ts";

const PROGRAM = "11111111111111111111111111111111" as Address;

const payData = new Uint8Array(16);
payData.set(anchorDiscriminator("pay"), 0);
payData[8] = 1;

const fetchedWithInnerGroups = (groups: ReadonlyArray<number>): FetchedTransaction => {
  const child = { programIndex: 0, accounts: [], data: payData, stackHeight: 2 };
  return {
    slot: 1,
    blockTime: undefined,
    wire: new Uint8Array(),
    transaction: {
      signatures: [],
      messageBytes: new Uint8Array(),
      message: {
        version: "legacy",
        header: { requiredSignatures: 1, readonlySigned: 0, readonlyUnsigned: 0 },
        accountKeys: [PROGRAM],
        recentBlockhash: PROGRAM as unknown as Blockhash,
        instructions: [{ programIndex: 0, accounts: [], data: new Uint8Array() }],
      },
    },
    meta: {
      err: false,
      fee: 0n,
      preBalances: [],
      postBalances: [],
      preTokenBalances: [],
      postTokenBalances: [],
      loadedWritable: [],
      loadedReadonly: [],
      innerInstructions: groups.map((index) => ({ index, instructions: [child] })),
    },
  };
};

describe("escrowInvocations inner instruction groups", () => {
  it('rejects a repeated or out-of-transaction inner group instead of counting its escrow call twice or dropping it (spec/settlement/escrow.md, "Events apply once, in canonical block and event order")', () => {
    const outcome = (groups: ReadonlyArray<number>) => {
      const result = escrowInvocations(fetchedWithInnerGroups(groups), PROGRAM);
      return result.kind === "decoded" ? `decoded:${result.value.length}` : `malformed:${result.issue}`;
    };
    assert.deepStrictEqual(
      { single: outcome([0]), repeated: outcome([0, 0]), negative: outcome([-1]), pastEnd: outcome([1]) },
      { single: "decoded:1", repeated: "malformed:duplicateInnerGroup", negative: "malformed:innerOutsideTransaction", pastEnd: "malformed:innerOutsideTransaction" },
    );
  });
});
