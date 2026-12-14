// spec/settlement/escrow.md, "Events apply once, in canonical block and event order"
import type { Address, FetchedTransaction } from "@repo/platform/chain/solanaWire";
import { describe, expect, it } from "vitest";
import { anchorDiscriminator, escrowInvocations } from "../src/chain/solana/instructions.ts";

const program = "11111111111111111111111111111111" as Address;
const pay = new Uint8Array([...anchorDiscriminator("pay"), 1, 0, 0, 0, 0, 0, 0, 0]);
const fetched = (groups: ReadonlyArray<{ index: number; stackHeight?: number }>): FetchedTransaction => ({
  slot: 1,
  blockTime: undefined,
  wire: new Uint8Array(),
  transaction: {
    signatures: [],
    messageBytes: new Uint8Array(),
    message: {
      version: "legacy",
      header: { requiredSignatures: 1, readonlySigned: 0, readonlyUnsigned: 0 },
      accountKeys: [program],
      recentBlockhash: program,
      instructions: [{ programIndex: 0, accounts: [], data: pay }],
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
    innerInstructions: groups.map((group) => ({
      index: group.index,
      instructions: [{ programIndex: 0, accounts: [], data: pay, stackHeight: group.stackHeight ?? 2 }],
    })),
  },
}) as unknown as FetchedTransaction;

describe("escrow inner instruction groups", () => {
  it("refuses a duplicated inner group instead of counting its children twice", () => {
    expect(escrowInvocations(fetched([{ index: 0 }, { index: 0 }]), program)).toEqual({ kind: "malformed", issue: "innerOutsideTransaction" });
  });

  it("refuses a negative inner group instead of ignoring it", () => {
    expect(escrowInvocations(fetched([{ index: -1 }]), program)).toEqual({ kind: "malformed", issue: "innerOutsideTransaction" });
  });

  it("still reads one inner group once", () => {
    const read = escrowInvocations(fetched([{ index: 0 }]), program);
    expect(read.kind).toBe("decoded");
    if (read.kind === "decoded") expect(read.value[0]?.children).toHaveLength(1);
  });
});
