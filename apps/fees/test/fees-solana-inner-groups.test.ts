// spec/fees/submissionFeeDeposits.md, "Final states and fee income follow the contract's finalized events"
import { describe, expect, it } from "vitest";
import { SOLANA_SUBMISSION_FEE_PROGRAM_ID, submissionSettlement } from "../src/submissionFee/solanaProgram.ts";

const citation = 'spec/fees/submissionFeeDeposits.md, "Final states and fee income follow the contract\'s finalized events"';
const programId = SOLANA_SUBMISSION_FEE_PROGRAM_ID ?? "";
const deposit = "9EyxVhhnCJH4QL5bDsRyukrkHFyitFMuf45UDdLxm4BY";
const child = { programIdIndex: 0, accounts: [], data: "1", stackHeight: 2 };

function transaction(innerInstructions: readonly unknown[]): unknown {
  return {
    meta: { err: null, innerInstructions },
    transaction: {
      message: {
        accountKeys: ["11111111111111111111111111111111"],
        instructions: [{ programIdIndex: 0, accounts: [], data: "1" }],
      },
    },
  };
}

describe("Solana submission-fee settlement reads refuse malformed inner-instruction groups", () => {
  it(`refuses a group naming no top-level instruction instead of reading no settlement (${citation})`, () => {
    for (const index of [1, 5, -1]) {
      expect(submissionSettlement(transaction([{ index, instructions: [child] }]), programId, deposit, 1))
        .toEqual({ ok: false, issue: "Invalid Solana transaction record" });
    }
  });

  it(`refuses duplicate groups for one top-level instruction instead of dropping the first (${citation})`, () => {
    expect(submissionSettlement(transaction([
      { index: 0, instructions: [child] },
      { index: 0, instructions: [] },
    ]), programId, deposit, 1)).toEqual({ ok: false, issue: "Invalid Solana transaction record" });
  });

  it(`still reads a transaction whose inner groups name each top-level instruction once (${citation})`, () => {
    expect(submissionSettlement(transaction([{ index: 0, instructions: [child] }]), programId, deposit, 1))
      .toEqual({ ok: true, settlement: null });
    expect(submissionSettlement(transaction([]), programId, deposit, 1)).toEqual({ ok: true, settlement: null });
  });
});
