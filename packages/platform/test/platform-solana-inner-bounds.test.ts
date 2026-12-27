import { describe, expect, it } from "vitest";
import {
  SYSTEM_PROGRAM,
  base64Encode,
  encodeTransaction,
  signatureOf,
  transactionFromRpc,
} from "../src/chain/solanaWire.ts";

const payer = "11111111111111111111111111111112";
const signatureBytes = new Uint8Array(64).fill(7);
const wire = encodeTransaction({
  signatures: [signatureBytes],
  message: {
    version: "legacy",
    header: { requiredSignatures: 1, readonlySigned: 0, readonlyUnsigned: 1 },
    accountKeys: [payer, SYSTEM_PROGRAM],
    recentBlockhash: SYSTEM_PROGRAM,
    instructions: [{ programIndex: 1, accounts: [0], data: Uint8Array.of(1) }],
  },
});
const signature = signatureOf(signatureBytes);

function reply(innerInstructions: unknown) {
  return {
    slot: 101,
    transaction: [base64Encode(wire ?? new Uint8Array()), "base64"],
    meta: {
      err: null,
      fee: 5000,
      preBalances: [10, 0],
      postBalances: [5, 0],
      innerInstructions,
    },
  } as Parameters<typeof transactionFromRpc>[0];
}

describe("transactionFromRpc inner instruction bounds", () => {
  it('refuses inner instructions naming instructions or accounts the decoded transaction does not have (spec/settlement/solanaScan.md, "Stale or partial work leaves the authoritative prefix intact")', () => {
    expect(wire).toBeDefined();
    expect(signature).toBeDefined();
    if (signature === undefined) return;
    const valid = transactionFromRpc(
      reply([{ index: 0, instructions: [{ programIdIndex: 1, accounts: [0, 1], data: "3Bxs4NNf", stackHeight: 2 }] }]),
      signature,
    );
    expect(valid.kind).toBe("decoded");
    for (const inner of [
      [{ index: 1, instructions: [] }],
      [{ index: 0, instructions: [{ programIdIndex: 2, accounts: [0], data: "3Bxs4NNf" }] }],
      [{ index: 0, instructions: [{ programIdIndex: 1, accounts: [0, 2], data: "3Bxs4NNf" }] }],
    ]) {
      expect(transactionFromRpc(reply(inner), signature).kind).toBe("malformed");
    }
  });
});
