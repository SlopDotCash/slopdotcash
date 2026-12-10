import { describe, expect, it } from "vitest";
import { base58Encode } from "@repo/platform/chain/solana";
import {
  CLASSIC_TOKEN_PROGRAM,
  SOLANA_SUBMISSION_FEE_MINT,
  SOLANA_SUBMISSION_FEE_PROGRAM_ID,
  submissionSettlement,
  submissionVaultAddress,
} from "../src/submissionFee/solanaProgram.ts";

function u64Le(n: bigint): Uint8Array {
  const out = new Uint8Array(8);
  let v = n;
  for (let i = 0; i < 8; i += 1) {
    out[i] = Number(v & 0xffn);
    v >>= 8n;
  }
  return out;
}

describe("submissionSettlement reclaim + same-tx CloseAccount / Transfer", () => {
  const programId = SOLANA_SUBMISSION_FEE_PROGRAM_ID!;
  const mint = SOLANA_SUBMISSION_FEE_MINT;
  const vault = submissionVaultAddress(programId, mint);
  const payer = "9EyxVhhnCJH4QL5bDsRyukrkHFyitFMuf45UDdLxm4BY";
  const config = "11111111111111111111111111111112";
  const deposit = "11111111111111111111111111111113";
  const destination = "11111111111111111111111111111114";
  const accountKeys = [payer, config, deposit, mint, vault, destination, programId, CLASSIC_TOKEN_PROGRAM];
  const reclaimData = new Uint8Array([44, 177, 236, 249, 145, 109, 163, 186]);
  const transferCheckedData = new Uint8Array([12, ...u64Le(2_000_000n), 6]);

  it("accepts reclaim when destination token account is closed in the same tx", () => {
    const tx = {
      slot: 474211700,
      blockTime: 1796900000,
      transaction: {
        message: {
          accountKeys,
          instructions: [{ programIdIndex: 6, accounts: [0, 1, 2, 0, 3, 4, 5], data: base58Encode(reclaimData) }],
        },
      },
      meta: {
        err: null,
        preTokenBalances: [],
        postTokenBalances: [],
        innerInstructions: [
          {
            index: 0,
            instructions: [{ programIdIndex: 7, accounts: [4, 3, 5, 1], data: base58Encode(transferCheckedData), stackHeight: 2 }],
          },
        ],
      },
    };
    expect(submissionSettlement(tx, programId, deposit, 1)).toEqual({
      ok: true,
      settlement: {
        kind: "reclaimed",
        destination,
        mint,
        amount: "2000000",
        destinationOwner: payer,
        destinationRose: "0",
      },
    });
  });

  it("still rejects non-reclaim resolve when destination postTokenBalances is missing", () => {
    const resolveRefund = new Uint8Array([246, 150, 236, 206, 108, 63, 58, 10, 1, ...u64Le(1n)]);
    const tx = {
      slot: 474211700,
      blockTime: 1796900000,
      transaction: {
        message: {
          accountKeys,
          instructions: [{ programIdIndex: 6, accounts: [0, 1, 2, 0, 3, 4, 5], data: base58Encode(resolveRefund) }],
        },
      },
      meta: {
        err: null,
        preTokenBalances: [],
        postTokenBalances: [],
        innerInstructions: [
          {
            index: 0,
            instructions: [{ programIdIndex: 7, accounts: [4, 3, 5, 1], data: base58Encode(transferCheckedData), stackHeight: 2 }],
          },
        ],
      },
    };
    expect(submissionSettlement(tx, programId, deposit, 1)).toEqual({
      ok: false,
      issue: "Invalid transaction token balances",
    });
  });
});
