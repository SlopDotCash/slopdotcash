// spec/fees/submissionFeeDeposits.md, "A deposit pays its pull request only when it meets every term, and only one deposit pays it"
import { describe, expect, it } from "vitest";
import { buildSolanaMessage, buildUnsignedTransaction } from "../src/submissionFee/solanaProgram.ts";

describe("fees Solana unsigned transaction signature count", () => {
  it('refuses a signature count no compact-u16 can name instead of building another transaction (spec/fees/submissionFeeDeposits.md, "A deposit pays its pull request only when it meets every term, and only one deposit pays it")', () => {
    const message = new Uint8Array([7, 8, 9]);
    expect([...buildUnsignedTransaction(message)]).toEqual([1, ...new Array(64).fill(0), 7, 8, 9]);
    expect(buildUnsignedTransaction(message, 0)).toEqual(new Uint8Array([0, 7, 8, 9]));
    for (const count of [65_536, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(() => buildUnsignedTransaction(message, count)).toThrow(RangeError);
    }
  });

  it('refuses a message whose instruction data no compact-u16 can measure (spec/fees/submissionFeeDeposits.md, "A deposit pays its pull request only when it meets every term, and only one deposit pays it")', () => {
    const payer = "11111111111111111111111111111111";
    const instruction = { programId: payer, keys: [], data: new Uint8Array(65_536) };
    expect(buildSolanaMessage(payer, payer, [instruction])).toBeUndefined();
  });
});
