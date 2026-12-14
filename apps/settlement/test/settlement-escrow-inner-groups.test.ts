// spec/settlement/escrow.md, "Events apply once, in canonical block and event order"
import { describe, expect, it } from "vitest";
import type { Address, Blockhash, FetchedTransaction } from "@repo/platform/chain/solanaWire";
import { concat, u64le, type U64 } from "../src/chain/solana/bytes.ts";
import { anchorDiscriminator, escrowInvocations } from "../src/chain/solana/instructions.ts";

const PROGRAM = "Fg6PaFpoGXkYsidMpWTK6W2BeZ7FEfcYkg476zPFsLnS" as Address;

const citation = 'spec/settlement/escrow.md, "Events apply once, in canonical block and event order"';

const fetchedWithInnerGroups = (groups: ReadonlyArray<number>): FetchedTransaction => {
  const child = { programIndex: 0, accounts: [], data: concat(anchorDiscriminator("pay"), u64le(1n as U64)), stackHeight: 2 };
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

describe("Solana escrow invocation inner-instruction groups", () => {
  it(`decodes one inner group naming the top-level instruction once (${citation})`, () => {
    const read = escrowInvocations(fetchedWithInnerGroups([0]), PROGRAM);
    expect(read.kind).toBe("decoded");
    if (read.kind === "decoded") {
      expect(read.value).toHaveLength(1);
      expect(read.value[0]?.position).toBe(1);
      expect(read.value[0]?.call?.name).toBe("pay");
    }
  });

  it(`refuses two inner groups naming the same top-level instruction (${citation})`, () => {
    expect(escrowInvocations(fetchedWithInnerGroups([0, 0]), PROGRAM)).toEqual({ kind: "malformed", issue: "innerOutsideTransaction" });
  });

  it(`refuses an inner group naming no top-level instruction (${citation})`, () => {
    expect(escrowInvocations(fetchedWithInnerGroups([1]), PROGRAM)).toEqual({ kind: "malformed", issue: "innerOutsideTransaction" });
  });
});
