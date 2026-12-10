// spec/fees/submissionFeeDeposits.md, "Final states and fee income follow the contract's finalized events"
import { describe, expect, it } from "vitest";
import { base58Encode } from "@repo/platform/chain/solana";
import {
  CLASSIC_TOKEN_PROGRAM,
  SOLANA_SUBMISSION_FEE_MINT,
  SOLANA_SUBMISSION_FEE_PROGRAM_ID,
  associatedUsdcAccount,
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

describe("submissionSettlement reclaim when the destination closes or drains in the same tx", () => {
  const programId = SOLANA_SUBMISSION_FEE_PROGRAM_ID!;
  const mint = SOLANA_SUBMISSION_FEE_MINT;
  const vault = submissionVaultAddress(programId, mint);
  const payer = "9EyxVhhnCJH4QL5bDsRyukrkHFyitFMuf45UDdLxm4BY";
  const config = "11111111111111111111111111111112";
  const deposit = "11111111111111111111111111111113";
  const destination = associatedUsdcAccount(payer, mint) ?? "";
  const drainTarget = "11111111111111111111111111111115";
  const delegate = "11111111111111111111111111111117";
  const thirdParty = "11111111111111111111111111111118";
  const accountKeys = [payer, config, deposit, mint, vault, destination, programId, CLASSIC_TOKEN_PROGRAM, drainTarget, delegate, thirdParty];
  const reclaimData = new Uint8Array([44, 177, 236, 249, 145, 109, 163, 186]);
  const transferCheckedData = new Uint8Array([12, ...u64Le(2_000_000n), 6]);
  const closeAccountData = new Uint8Array([9]);

  function settlementTx(options: {
    readonly preAmount?: string;
    readonly postAmount?: string | null;
    readonly preOwner?: string;
    readonly preMint?: string;
    readonly close?: boolean;
    readonly closeAuthority?: string;
    readonly malformedCloseFirst?: boolean;
    readonly malformedCloseOnly?: boolean;
    readonly destinationIndex?: number;
    readonly drain?: boolean;
    readonly refund?: boolean;
  }): unknown {
    const destIndex = options.destinationIndex ?? 5;
    const closeAuthorityIndex = accountKeys.indexOf(options.closeAuthority ?? payer);
    const instructions: Record<string, unknown>[] = [
      {
        programIdIndex: 6,
        accounts: [0, 1, 2, 0, 3, 4, destIndex],
        data: base58Encode(options.refund === true
          ? new Uint8Array([246, 150, 236, 206, 108, 63, 58, 10, 1, ...u64Le(1n)])
          : reclaimData),
      },
    ];
    if (options.malformedCloseFirst === true || options.malformedCloseOnly === true) {
      instructions.push({
        programIdIndex: 7,
        accounts: [destIndex, 0],
        data: base58Encode(closeAccountData),
      });
    }
    if (options.close === true) {
      instructions.push({
        programIdIndex: 7,
        accounts: [destIndex, 0, closeAuthorityIndex],
        data: base58Encode(closeAccountData),
      });
    }
    if (options.drain === true) {
      instructions.push({
        programIdIndex: 7,
        accounts: [destIndex, 3, 8, 0],
        data: base58Encode(transferCheckedData),
      });
    }
    return {
      slot: 474211700,
      blockTime: 1796900000,
      transaction: {
        message: {
          accountKeys,
          instructions,
        },
      },
      meta: {
        err: null,
        preTokenBalances: options.preAmount === undefined
          ? []
          : [{ accountIndex: destIndex, mint: options.preMint ?? mint, owner: options.preOwner ?? payer, uiTokenAmount: { amount: options.preAmount } }],
        postTokenBalances: options.postAmount === undefined || options.postAmount === null
          ? []
          : [{ accountIndex: destIndex, mint, owner: payer, uiTokenAmount: { amount: options.postAmount } }],
        innerInstructions: [
          {
            index: 0,
            instructions: [{ programIdIndex: 7, accounts: [4, 3, destIndex, 1], data: base58Encode(transferCheckedData), stackHeight: 2 }],
          },
        ],
      },
    };
  }

  it("accepts a reclaim when the destination token account is closed in the same tx", () => {
    expect(submissionSettlement(settlementTx({ preAmount: "0", close: true }), programId, deposit, 1)).toEqual({
      ok: true,
      settlement: {
        kind: "reclaimed",
        destination,
        mint,
        amount: "2000000",
        destinationOwner: payer,
        destinationRose: "2000000",
      },
    });
  });

  it("accepts a reclaim when the destination was created and closed in the same tx", () => {
    expect(submissionSettlement(settlementTx({ close: true }), programId, deposit, 1)).toEqual({
      ok: true,
      settlement: {
        kind: "reclaimed",
        destination,
        mint,
        amount: "2000000",
        destinationOwner: payer,
        destinationRose: "2000000",
      },
    });
  });

  it("refuses a created-and-closed reclaim whose destination is not the payer's associated token account", () => {
    expect(submissionSettlement(settlementTx({ close: true, destinationIndex: 10 }), programId, deposit, 1)).toEqual({
      ok: false,
      issue: "The settlement destination is not the payer's associated token account",
    });
  });

  it("accepts a created-and-closed reclaim to the payer's ATA even when a delegate closes it", () => {
    expect(submissionSettlement(settlementTx({ close: true, closeAuthority: delegate }), programId, deposit, 1)).toEqual({
      ok: true,
      settlement: {
        kind: "reclaimed",
        destination,
        mint,
        amount: "2000000",
        destinationOwner: payer,
        destinationRose: "2000000",
      },
    });
  });

  it("accepts a closed reclaim when a malformed close precedes the well-formed close", () => {
    expect(submissionSettlement(settlementTx({ preAmount: "0", close: true, malformedCloseFirst: true }), programId, deposit, 1)).toEqual({
      ok: true,
      settlement: {
        kind: "reclaimed",
        destination,
        mint,
        amount: "2000000",
        destinationOwner: payer,
        destinationRose: "2000000",
      },
    });
  });

  it("still refuses a reclaim when the only close is malformed", () => {
    expect(submissionSettlement(settlementTx({ preAmount: "0", malformedCloseOnly: true }), programId, deposit, 1)).toEqual({
      ok: false,
      issue: "Invalid transaction token balances",
    });
  });

  it("still refuses a reclaim whose destination vanishes with no CloseAccount in the tx", () => {
    expect(submissionSettlement(settlementTx({ preAmount: "0" }), programId, deposit, 1)).toEqual({
      ok: false,
      issue: "Invalid transaction token balances",
    });
  });

  it("still refuses a resolve whose destination postTokenBalances is missing", () => {
    expect(submissionSettlement(settlementTx({ preAmount: "0", close: true, refund: true }), programId, deposit, 1)).toEqual({
      ok: false,
      issue: "Invalid transaction token balances",
    });
  });

  it("still refuses a closed destination that held another token before the tx", () => {
    expect(submissionSettlement(
      settlementTx({ preAmount: "0", preMint: "11111111111111111111111111111116", close: true }),
      programId,
      deposit,
      1,
    )).toEqual({
      ok: false,
      issue: "The settlement destination holds another token",
    });
  });

  it("keeps the observed balance rise for a reclaim whose destination stays open", () => {
    expect(submissionSettlement(settlementTx({ preAmount: "0", postAmount: "2000000" }), programId, deposit, 1)).toEqual({
      ok: true,
      settlement: {
        kind: "reclaimed",
        destination,
        mint,
        amount: "2000000",
        destinationOwner: payer,
        destinationRose: "2000000",
      },
    });
  });

  it("parses a reclaim whose destination drained in the same tx instead of refusing the receipt", () => {
    expect(submissionSettlement(settlementTx({ preAmount: "0", postAmount: "0", drain: true }), programId, deposit, 1)).toEqual({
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
});
