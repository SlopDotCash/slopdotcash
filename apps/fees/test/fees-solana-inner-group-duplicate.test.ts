// spec/fees/submissionFeeDeposits.md, "Final states and fee income follow the contract's finalized events"
import { base58Encode } from "@repo/platform/chain/solana";
import { assert, describe, it } from "@effect/vitest";
import {
  CLASSIC_TOKEN_PROGRAM,
  SOLANA_SUBMISSION_FEE_KEPT_TO,
  SOLANA_SUBMISSION_FEE_MINT,
  SOLANA_SUBMISSION_FEE_PROGRAM_ID,
  associatedUsdcAccount,
  reclaimInstruction,
  submissionDepositAddress,
  submissionSettlement,
  submissionVaultAddress,
} from "../src/submissionFee/solanaProgram.ts";

describe("submissionSettlement inner instructions", () => {
  it(`refuses a transaction record that lists one inner-instruction group twice instead of keeping only the last group (spec/fees/submissionFeeDeposits.md, "Final states and fee income follow the contract's finalized events")`, () => {
    const programId = SOLANA_SUBMISSION_FEE_PROGRAM_ID ?? "";
    const payer = SOLANA_SUBMISSION_FEE_KEPT_TO;
    const mint = SOLANA_SUBMISSION_FEE_MINT;
    const deposit = submissionDepositAddress(programId, payer, 31n) ?? "";
    const vault = submissionVaultAddress(programId, mint) ?? "";
    const destination = associatedUsdcAccount(payer, mint) ?? "";
    const ix = reclaimInstruction({ programId, payer, deposit, mint, destination });
    assert.isDefined(ix);
    if (ix === undefined) return;
    const accountKeys = [...new Set([ix.programId, CLASSIC_TOKEN_PROGRAM, ...ix.keys.map((key) => key.pubkey)])];
    const transferData = new Uint8Array(10);
    transferData[0] = 12;
    new DataView(transferData.buffer).setBigUint64(1, 2_000_000n, true);
    transferData[9] = 6;
    const group = {
      index: 0,
      instructions: [
        {
          stackHeight: 2,
          programIdIndex: accountKeys.indexOf(CLASSIC_TOKEN_PROGRAM),
          accounts: [accountKeys.indexOf(vault), accountKeys.indexOf(mint), accountKeys.indexOf(destination), accountKeys.indexOf(deposit)],
          data: base58Encode(transferData),
        },
      ],
    };
    const transaction = (innerInstructions: ReadonlyArray<unknown>) => ({
      transaction: {
        message: {
          accountKeys,
          instructions: [
            {
              programIdIndex: accountKeys.indexOf(ix.programId),
              accounts: ix.keys.map((key) => accountKeys.indexOf(key.pubkey)),
              data: base58Encode(ix.data),
            },
          ],
        },
      },
      meta: { err: null, innerInstructions, preTokenBalances: [], postTokenBalances: [] },
    });
    const settled = submissionSettlement(transaction([group]), programId, deposit, 31);
    assert.strictEqual(settled.ok, true);
    if (settled.ok) assert.strictEqual(settled.settlement?.amount, "2000000");
    assert.deepStrictEqual(submissionSettlement(transaction([group, { index: 0, instructions: [] }]), programId, deposit, 31), {
      ok: false,
      issue: "Invalid Solana transaction record",
    });
  });

  it(`refuses a reclaim instruction carrying bytes past its discriminator instead of recording the deposit as reclaimed (spec/fees/submissionFeeDeposits.md, "Final states and fee income follow the contract's finalized events")`, () => {
    const programId = SOLANA_SUBMISSION_FEE_PROGRAM_ID ?? "";
    const payer = SOLANA_SUBMISSION_FEE_KEPT_TO;
    const mint = SOLANA_SUBMISSION_FEE_MINT;
    const deposit = submissionDepositAddress(programId, payer, 31n) ?? "";
    const vault = submissionVaultAddress(programId, mint) ?? "";
    const destination = associatedUsdcAccount(payer, mint) ?? "";
    const ix = reclaimInstruction({ programId, payer, deposit, mint, destination });
    assert.isDefined(ix);
    if (ix === undefined) return;
    const accountKeys = [...new Set([ix.programId, CLASSIC_TOKEN_PROGRAM, ...ix.keys.map((key) => key.pubkey)])];
    const transferData = new Uint8Array(10);
    transferData[0] = 12;
    new DataView(transferData.buffer).setBigUint64(1, 2_000_000n, true);
    transferData[9] = 6;
    const transaction = (data: Uint8Array) => ({
      transaction: {
        message: {
          accountKeys,
          instructions: [
            {
              programIdIndex: accountKeys.indexOf(ix.programId),
              accounts: ix.keys.map((key) => accountKeys.indexOf(key.pubkey)),
              data: base58Encode(data),
            },
          ],
        },
      },
      meta: {
        err: null,
        innerInstructions: [
          {
            index: 0,
            instructions: [
              {
                stackHeight: 2,
                programIdIndex: accountKeys.indexOf(CLASSIC_TOKEN_PROGRAM),
                accounts: [accountKeys.indexOf(vault), accountKeys.indexOf(mint), accountKeys.indexOf(destination), accountKeys.indexOf(deposit)],
                data: base58Encode(transferData),
              },
            ],
          },
        ],
        preTokenBalances: [],
        postTokenBalances: [],
      },
    });
    const settled = submissionSettlement(transaction(ix.data), programId, deposit, 31);
    assert.strictEqual(settled.ok, true);
    if (settled.ok) assert.strictEqual(settled.settlement?.kind, "reclaimed");
    assert.deepStrictEqual(submissionSettlement(transaction(new Uint8Array([...ix.data, 0])), programId, deposit, 31), {
      ok: false,
      issue: "Malformed reclaim instruction",
    });
  });
});
